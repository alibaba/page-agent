/**
 * Convert between Chat Completions and OpenAI Responses API formats
 */
import { InvokeError, InvokeErrorTypes } from './errors'
import type { Message } from './types'

export function toResponsesRequest(chatRequest: Record<string, any>): Record<string, unknown> {
	const { messages, tools, tool_choice: toolChoice, ...rest } = chatRequest
	return {
		...rest,
		input: messages.flatMap(toInputItems),
		// The Responses API rewrites tool schemas into strict mode unless `strict` is explicitly false
		tools: tools.map((tool: any) => ({ type: tool.type, ...tool.function, strict: false })),
		tool_choice: toolChoice.function
			? { type: toolChoice.type, name: toolChoice.function.name }
			: toolChoice,
		store: false,
	}
}

function toInputItems({ role, content, tool_calls: toolCalls = [], tool_call_id }: Message) {
	if (role === 'tool') {
		return [{ type: 'function_call_output', call_id: tool_call_id, output: content ?? '' }]
	}
	return [
		...(content ? [{ role, content }] : []),
		...toolCalls.map((call) => ({
			type: 'function_call',
			call_id: call.id,
			name: call.function.name,
			arguments: call.function.arguments,
		})),
	]
}

export function toChatCompletion(response: any) {
	if (response.status === 'failed') {
		throw new InvokeError(
			InvokeErrorTypes.SERVER_ERROR,
			`Response failed: ${response.error?.message}`,
			response.error,
			response
		)
	}
	if (!Array.isArray(response.output)) return {}

	const parts = response.output
		.filter((item: any) => item.type === 'message')
		.flatMap((item: any) => item.content)

	return {
		choices: [
			{
				finish_reason: getFinishReason(response, parts),
				message: {
					role: 'assistant',
					content: parts.map((part: any) => part.text).join(''),
					tool_calls: response.output
						.filter((item: any) => item.type === 'function_call')
						.map((item: any) => ({
							id: item.call_id,
							type: 'function',
							function: { name: item.name, arguments: item.arguments },
						})),
				},
			},
		],
		usage: response.usage && {
			prompt_tokens: response.usage.input_tokens,
			completion_tokens: response.usage.output_tokens,
			total_tokens: response.usage.total_tokens,
			prompt_tokens_details: response.usage.input_tokens_details,
			completion_tokens_details: response.usage.output_tokens_details,
		},
	}
}

function getFinishReason(response: any, parts: any[]): string {
	if (parts.some((part) => part.type === 'refusal')) return 'content_filter'
	if (response.status === 'completed') return 'stop'
	const reason = response.incomplete_details?.reason
	return reason === 'max_output_tokens' ? 'length' : (reason ?? response.status)
}
