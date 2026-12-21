// MIT, narumitw-pi-auto-thinking-0.1.15/src/auto-thinking.ts. Pure excerpts. npm tarball SHA-256 a0e3e38aa0c4c25e6b132abde99ed7ffc7dfefcd2cf9c4b7e1bfbae2379d7964
type ThinkingLevel = "minimal" | "low" | "medium" | "high" | "xhigh";
type ScoreSignal = {
	label: string;
	weight: number;
};

type PromptScore = {
	score: number;
	baseLevel: ThinkingLevel;
	signals: ScoreSignal[];
};

const RULES: Array<{
	label: string;
	weight: number;
	patterns: RegExp[];
}> = [
	{
		label: "quick or brief response requested",
		weight: -2,
		patterns: [
			/\b(quick|brief|short|concise|fast|simple|tl;dr)\b/i,
			/(快速|簡短|簡潔|簡單|摘要|不用詳細)/,
		],
	},
	{
		label: "simple explanation or translation",
		weight: -1,
		patterns: [
			/\b(explain|translate|summari[sz]e|what is|how do i)\b/i,
			/(解釋|翻譯|說明|什麼是|怎麼)/,
		],
	},
	{
		label: "implementation or editing task",
		weight: 2,
		patterns: [
			/\b(implement|add|update|change|modify|fix|create|write|build)\b/i,
			/(實作|新增|更新|修改|修正|建立|撰寫|完成)/,
		],
	},
	{
		label: "debugging or failure investigation",
		weight: 2,
		patterns: [
			/\b(bug|debug|error|exception|stack trace|traceback|failing|fails|failure|broken)\b/i,
			/(錯誤|除錯|失敗|例外|堆疊|壞掉|修 bug)/i,
		],
	},
	{
		label: "tests, lint, or typechecking mentioned",
		weight: 1,
		patterns: [
			/\b(test|tests|testing|lint|typecheck|typescript|tsc|biome|ruff|pytest|ci)\b/i,
			/(測試|型別|檢查|CI|lint)/i,
		],
	},
	{
		label: "design, architecture, or planning task",
		weight: 3,
		patterns: [
			/\b(design|architecture|architect|plan|roadmap|proposal|trade-?off|review the plan)\b/i,
			/(設計|架構|計畫|規劃|取捨|方案|審查計畫)/,
		],
	},
	{
		label: "migration, refactor, or compatibility work",
		weight: 3,
		patterns: [
			/\b(migrat(e|ion)|refactor|restructure|compatibility|backwards compatible|breaking change)\b/i,
			/(遷移|重構|相容|破壞性變更)/,
		],
	},
	{
		label: "security, concurrency, or data-risk topic",
		weight: 3,
		patterns: [
			/\b(security|permission|auth|token|secret|credential|race|concurrency|transaction|data loss|rollback|recovery)\b/i,
			/(安全|權限|認證|密鑰|憑證|併發|交易|資料遺失|回復|復原)/,
		],
	},
	{
		label: "deep reasoning explicitly requested",
		weight: 3,
		patterns: [
			/\b(think hard|think deeply|deep dive|carefully|thorough|comprehensive|ultrathink)\b/i,
			/(仔細|深入|完整|全面|深度思考|認真想)/,
		],
	},
];

function scorePrompt(prompt: string, hasImages: boolean): PromptScore {
	const signals: ScoreSignal[] = [];
	const normalizedPrompt = prompt.trim();

	for (const rule of RULES) {
		if (rule.patterns.some((pattern) => pattern.test(normalizedPrompt))) {
			signals.push({ label: rule.label, weight: rule.weight });
		}
	}

	const codeBlockCount = countMatches(normalizedPrompt, /```/g) / 2;
	if (codeBlockCount >= 1) signals.push({ label: "code block included", weight: 1 });

	const filePathCount = countFilePaths(normalizedPrompt);
	if (filePathCount >= 3) signals.push({ label: "multiple file paths mentioned", weight: 2 });
	else if (filePathCount >= 1) signals.push({ label: "file path mentioned", weight: 1 });

	const longPromptWords = normalizedPrompt.split(/\s+/).filter(Boolean).length;
	if (longPromptWords >= 180) signals.push({ label: "long prompt", weight: 1 });

	if (hasImages) signals.push({ label: "image input attached", weight: 1 });

	const score = signals.reduce((total, signal) => total + signal.weight, 0);
	return { score, baseLevel: levelForScore(score), signals };
}

function levelForScore(score: number): ThinkingLevel {
	if (score <= 0) return "minimal";
	if (score <= 2) return "low";
	if (score <= 5) return "medium";
	if (score <= 8) return "high";
	return "xhigh";
}

function countMatches(value: string, pattern: RegExp): number {
	return [...value.matchAll(pattern)].length;
}

function countFilePaths(value: string): number {
	const pathMatches = value.match(
		/(?:^|[\s"'`(])(?:\.?\.?\/|~\/)?(?:[\w.-]+\/)+[\w.-]+(?:\.[\w-]+)?/g,
	);
	const filenameMatches = value.match(
		/\b[\w.-]+\.(?:ts|tsx|js|jsx|mjs|cjs|json|md|css|html|py|rs|go|java|kt|swift|sh|yml|yaml|toml)\b/g,
	);
	return new Set([...(pathMatches ?? []), ...(filenameMatches ?? [])]).size;
}
export { scorePrompt };
