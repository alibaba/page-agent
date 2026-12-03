import { afterEach, expect, it, vi } from 'vitest'

import { Panel } from './Panel'
import type { PanelAgentAdapter } from './types'

import styles from './Panel.module.css'

let panel: Panel | undefined

afterEach(() => {
	panel?.dispose()
})

it.each([false, undefined])(
	'dismisses the answer field on Stop (promptForNextTask: %s)',
	async (promptForNextTask) => {
		const controller = new AbortController()
		const agent = Object.assign(new EventTarget(), {
			status: 'running' as PanelAgentAdapter['status'],
			history: [] as { type: 'error'; message: string }[],
			lastResult: null,
			task: 'Ask for a preference',
			onAskUser: undefined as PanelAgentAdapter['onAskUser'],
			execute: vi.fn(),
			stop: async () => controller.abort(),
			dispose: vi.fn(),
		}) satisfies PanelAgentAdapter
		panel = new Panel(agent, { promptForNextTask })
		agent.dispatchEvent(new Event('statuschange'))

		const answer = agent.onAskUser!('Which option do you prefer?', { signal: controller.signal })
		const rejection = expect(answer).rejects.toMatchObject({ name: 'AbortError' })
		const input = panel.wrapper.querySelector('input')!
		const inputArea = input.closest(`.${styles.inputSectionWrapper}`)!
		expect(inputArea.classList.contains(styles.hidden)).toBe(false)
		input.value = 'An unfinished answer'
		panel.wrapper.querySelector<HTMLButtonElement>('button[title="Stop"]')!.click()
		await rejection
		expect(inputArea.classList.contains(styles.hidden)).toBe(true)

		agent.history.push({ type: 'error', message: 'Task aborted' })
		agent.dispatchEvent(new Event('historychange'))
		agent.status = 'stopped'
		agent.dispatchEvent(new Event('statuschange'))

		expect(inputArea.classList.contains(styles.hidden)).toBe(promptForNextTask === false)
		if (promptForNextTask !== false) {
			expect(input.value).toBe('')
			expect(input.placeholder).toContain('Enter new task')
		}
	}
)
