import { serve } from "@upstash/workflow/nextjs"
import { PDFParse } from "pdf-parse"


type EmailPayload = {
	message: string,
	subject: string,
	to: string
	attachment?: string,
}

export const { POST } = serve<EmailPayload>(async (context) => {
	const { message, subject, to, attachment } = context.requestPayload;

	const pdfContent = await context.run("Process PDF Attachment", async () => {
		if (!attachment) {
			return '';
		}

		// Download file
		const response = await fetch(attachment);
		if (!response.ok) {
			throw new Error(`Failed to download the attachment: ${response.status}`);
		}
		const data = await response.arrayBuffer();

		// Parse PDF
		const parser = new PDFParse({ data });
		try {
			const { text } = await parser.getText();
			return text;
		} catch (error) {
			console.error('Error parsing PDF:', error);
			return 'Unable to extract PDF content';
		} finally {
			await parser.destroy();
		}
	});

	const aiResponse = await context.api.openai.call("get ai response", {
		token: process.env.OPENAI_API_KEY!,
		operation: "chat.completions.create",
		body: {
			model: "gpt-6.2-sol",
			messages: [
				{
					role: "system",
					content: `You are an AI assistant that writes email responses. Write a natural, professional response 
                       that continues the email thread. The response should be concise but helpful, maintaining 
                       the flow of the conversation.`
				},
				{
					role: "user",
					content: `
                       Here's the email thread context. Please write a response to this email thread that addresses the latest message:
                       ${message}.

					   Here's the pdf attachment, if exists:
					   ${pdfContent}
					   `,
				}
			],
		},
	})

	await context.api.resend.call("Send LLM Proposal", {
		token: process.env.RESEND_API_KEY!,
		body: {
			from: "Acme <onboarding@resend.dev>",
			to,
			subject,
			text: aiResponse.body.choices[0].message.content
		}
	})
})
