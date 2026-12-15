import { AiRequestPayload, AiResponsePayload, DocumentChunk } from "./types";

const STOP_WORDS = new Set([
  "the", "be", "to", "of", "and", "a", "in", "that", "have", "i", "it", "for", "not", "on", "with",
  "he", "as", "you", "do", "at", "this", "but", "his", "by", "from", "they", "we", "say", "her",
  "she", "or", "an", "will", "my", "one", "all", "would", "there", "their", "what", "so", "up",
  "out", "if", "about", "who", "get", "which", "go", "me", "when", "make", "can", "like", "time",
  "no", "just", "him", "know", "take", "into", "your", "good", "some", "could", "them", "see",
  "other", "than", "then", "now", "look", "only", "come", "its", "over", "think", "also", "back",
  "after", "use", "two", "how", "our", "work", "first", "well", "way", "even", "new", "want",
  "because", "any", "these", "give", "most", "us", "is", "are", "was", "were", "been", "has", "had",
  "such", "more", "very", "may", "each", "should", "must", "can", "into", "between", "through",
]);

function splitSentences(text: string): string[] {
  return text
    .replace(/\r\n/g, "\n")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length >= 18);
}

function tokenizeWords(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter((w) => !STOP_WORDS.has(w));
}

function getWordFrequencies(text: string): Map<string, number> {
  const freq = new Map<string, number>();
  for (const w of tokenizeWords(text)) {
    freq.set(w, (freq.get(w) || 0) + 1);
  }
  return freq;
}

function getTopKeywords(text: string, limit: number = 8): string[] {
  const freq = getWordFrequencies(text);
  return Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([word]) => word.charAt(0).toUpperCase() + word.slice(1));
}

function rankSentences(text: string, maxCount: number = 5): string[] {
  const sentences = splitSentences(text);
  if (sentences.length <= maxCount) return sentences;

  const freq = getWordFrequencies(text);
  const scored = sentences.map((sentence, idx) => {
    const words = tokenizeWords(sentence);
    const wordScore = words.reduce((sum, w) => sum + (freq.get(w) || 0), 0);
    const lengthNorm = Math.max(words.length, 4);
    // Boost early thesis/topic sentences slightly
    const positionBoost = idx === 0 ? 1.35 : idx < 3 ? 1.15 : 1.0;
    return {
      sentence,
      idx,
      score: (wordScore / Math.sqrt(lengthNorm)) * positionBoost,
    };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxCount)
    .sort((a, b) => a.idx - b.idx)
    .map((item) => item.sentence);
}

function cleanSourceText(raw: string): string {
  return raw
    .replace(/--- DOCUMENT CONTENT ---/g, "")
    .replace(/--- END DOCUMENT CONTENT ---/g, "")
    .replace(/^Please summarize[\s\S]*?Format:\s*[A-Z]+[^\n]*\n+/i, "")
    .trim();
}

function summarizeOffline(
  rawText: string,
  format: "short" | "detailed" | "bullets" | "executive" | "chapter" = "bullets"
): string {
  const text = cleanSourceText(rawText);
  if (!text) return "No document text was provided to summarize.";

  const keywords = getTopKeywords(text, 6);
  const topShort = rankSentences(text, 3);
  const topBullets = rankSentences(text, 6);
  const topDetailed = rankSentences(text, 9);

  if (format === "short") {
    return `${topShort.join(" ")}\n\n**Key Topics:** ${keywords.join(", ") || "General"}`;
  }

  if (format === "executive") {
    return [
      "### Executive Overview",
      topShort[0] || text.slice(0, 220),
      "",
      "### Strategic Findings",
      ...topBullets.slice(1, 5).map((s) => `- ${s}`),
      "",
      "### Core Focus Areas",
      keywords.length > 0 ? keywords.map((k) => `- **${k}**`).join("\n") : "- General Document Review",
    ].join("\n");
  }

  if (format === "detailed" || format === "chapter") {
    return [
      "### Comprehensive Document Breakdown",
      topShort.join(" "),
      "",
      "### Key Points & Analysis",
      ...topDetailed.map((s, i) => `${i + 1}. ${s}`),
      "",
      "### Critical Terms",
      keywords.join(" • ") || "None extracted",
    ].join("\n");
  }

  return [
    "### 1. Core Summary",
    topShort.slice(0, 2).join(" "),
    "",
    "### 2. Key Takeaways",
    ...topBullets.map((s) => `- ${s}`),
    "",
    "### 3. Critical Concepts",
    keywords.length > 0 ? keywords.map((k) => `- **${k}**`).join("\n") : "- Primary theme",
  ].join("\n");
}

function generateNotesOffline(rawText: string, topic?: string, style: string = "detailed"): string {
  const text = cleanSourceText(rawText);
  const title = topic?.trim() || getTopKeywords(text, 2).join(" & ") || "Study Notes";
  const sentences = rankSentences(text, style === "revision" ? 6 : 10);
  const keywords = getTopKeywords(text, 8);

  const definitions = splitSentences(text)
    .filter((s) => /\b(is|are|refers to|means|defined as)\b/i.test(s))
    .slice(0, 4);

  if (sentences.length === 0) {
    return [
      `# ${title} — Revision Guide`,
      "",
      "### Core Framework",
      `- Define the primary objective and foundational principles of **${title}**.`,
      `- Break ${title} into key components, formulas, or stages.`,
      `- Practice applying ${title} with concrete examples and self-testing.`,
    ].join("\n");
  }

  return [
    `# ${title} (${style.charAt(0).toUpperCase() + style.slice(1)} Notes)`,
    "",
    "### Key Concepts & Keywords",
    keywords.map((k) => `\`${k}\``).join("  •  "),
    "",
    "### Structured Summary",
    ...sentences.map((s) => `- ${s}`),
    ...(definitions.length > 0
      ? ["", "### Core Definitions", ...definitions.map((d) => `> ${d}`)]
      : []),
    "",
    "### Quick Revision Checklist",
    ...keywords.slice(0, 4).map((k) => `- [ ] Explain **${k}** in your own words`),
  ].join("\n");
}

function generateQuizOffline(
  rawText: string,
  topic: string,
  count: number = 5,
  difficulty: string = "medium",
  qType: string = "multiple_choice"
): string {
  const text = cleanSourceText(rawText);
  const sentences = rankSentences(text, Math.max(count + 2, 6));
  const keywords = getTopKeywords(text, 15);
  const fallbackTerms = [
    topic || "Core Concept",
    "Primary Process",
    "Key Principle",
    "System Output",
    "Verification Step",
    "Structural Model",
  ];
  const pool = Array.from(new Set([...keywords, ...fallbackTerms]));

  const questions = [];
  for (let i = 0; i < count; i++) {
    const sourceSentence = sentences[i % Math.max(sentences.length, 1)] || "";
    const words = tokenizeWords(sourceSentence);
    const targetWordRaw =
      words.find((w) => w.length >= 5) ||
      pool[i % pool.length].toLowerCase();
    const targetDisplay = targetWordRaw.charAt(0).toUpperCase() + targetWordRaw.slice(1);

    if (qType === "true_false") {
      const statement = sourceSentence || `${topic || "This subject"} relies on structured core principles.`;
      questions.push({
        id: `q-${i + 1}`,
        question: `True or False: ${statement}`,
        options: ["True", "False"],
        correctAnswer: "True",
        explanation: `Directly supported by the study material: "${statement}"`,
        difficulty,
        type: "true_false",
      });
    } else {
      const distractors = pool
        .filter((item) => item.toLowerCase() !== targetDisplay.toLowerCase())
        .slice(0, 3);
      while (distractors.length < 3) {
        distractors.push(`Concept ${distractors.length + 1}`);
      }
      const options = [targetDisplay, ...distractors].sort((a, b) => a.localeCompare(b));
      const blanked = sourceSentence
        ? sourceSentence.replace(new RegExp(`\\b${targetWordRaw}\\b`, "i"), "________")
        : `Which key term is central to ${topic || "this topic"} (Item ${i + 1})?`;

      questions.push({
        id: `q-${i + 1}`,
        question: sourceSentence ? `Fill in the best term: "${blanked}"` : blanked,
        options,
        correctAnswer: targetDisplay,
        explanation: sourceSentence || `Key concept related to ${topic || targetDisplay}.`,
        difficulty,
        type: "multiple_choice",
      });
    }
  }

  return JSON.stringify(questions);
}

function generateFlashcardsOffline(rawText: string, topic: string, count: number = 8): string {
  const text = cleanSourceText(rawText);
  const sentences = rankSentences(text, Math.max(count, 8));
  const keywords = getTopKeywords(text, count + 4);

  const cards = [];
  for (let i = 0; i < count; i++) {
    const sentence = sentences[i % Math.max(sentences.length, 1)];
    const keyword = keywords[i % Math.max(keywords.length, 1)] || topic || `Concept ${i + 1}`;

    if (sentence) {
      cards.push({
        id: `fc-${i + 1}`,
        front: `Key Concept #${i + 1}: ${keyword}`,
        back: sentence,
        category: topic || "Study Deck",
      });
    } else {
      cards.push({
        id: `fc-${i + 1}`,
        front: `${topic || "Core Concept"} — Card ${i + 1}`,
        back: `Review definition, real-world use case, and key formula for ${keyword}.`,
        category: topic || "Study Deck",
      });
    }
  }

  return JSON.stringify(cards);
}

function analyzeResumeOffline(resumeText: string, jobDescription: string = ""): string {
  const words = resumeText.trim().split(/\s+/).filter(Boolean).length;
  const hasNumbers = /(\d+%|\$\d+|\d+\+|\b\d{2,}\b)/.test(resumeText);
  const actionVerbs = [
    "led", "built", "designed", "developed", "implemented", "architected", "optimized",
    "reduced", "increased", "launched", "managed", "delivered", "created", "automated",
  ];
  const foundVerbs = actionVerbs.filter((v) => new RegExp(`\\b${v}\\b`, "i").test(resumeText));

  const sections = ["experience", "education", "skills", "summary", "projects"];
  const missingSections = sections.filter((s) => !new RegExp(`\\b${s}\\b`, "i").test(resumeText));

  let keywordCoverage = "N/A (No job description provided)";
  let missingJdKeywords: string[] = [];
  let jdScoreBoost = 15;

  if (jobDescription.trim()) {
    const jdKeywords = getTopKeywords(jobDescription, 12);
    const matched = jdKeywords.filter((k) => new RegExp(`\\b${k}\\b`, "i").test(resumeText));
    missingJdKeywords = jdKeywords.filter((k) => !new RegExp(`\\b${k}\\b`, "i").test(resumeText));
    const pct = jdKeywords.length > 0 ? Math.round((matched.length / jdKeywords.length) * 100) : 0;
    keywordCoverage = `${pct}% (${matched.length}/${jdKeywords.length} priority keywords matched)`;
    jdScoreBoost = Math.round((pct / 100) * 25);
  }

  const baseScore =
    35 +
    Math.min(20, foundVerbs.length * 3) +
    (hasNumbers ? 15 : 0) +
    (5 - missingSections.length) * 3 +
    jdScoreBoost;
  const atsScore = Math.min(98, Math.max(30, baseScore));

  return [
    `### Offline ATS Resume Audit — Score: ${atsScore}/100`,
    "",
    `- **Word Count:** ${words} words ${words < 200 ? "(Consider expanding project impact)" : words > 900 ? "(Consider tightening to 1–2 pages)" : "(Balanced length)"}`,
    `- **Quantified Impact Metrics:** ${hasNumbers ? "Detected percentages/numbers (Strong)" : "None detected — add measurable outcomes (e.g. 'Reduced latency by 35%')"}`,
    `- **Action Verbs Detected (${foundVerbs.length}):** ${foundVerbs.slice(0, 8).join(", ") || "None — start bullets with Led, Built, Designed, Optimized"}`,
    `- **Job Keyword Alignment:** ${keywordCoverage}`,
    ...(missingSections.length > 0
      ? [`- **Missing Standard Sections:** ${missingSections.map((s) => s.toUpperCase()).join(", ")}`]
      : ["- **Section Structure:** All core ATS headings present."]),
    ...(missingJdKeywords.length > 0
      ? ["", "### Priority Keywords to Incorporate (If Honest to Your Experience)", ...missingJdKeywords.slice(0, 6).map((k) => `- ${k}`)]
      : []),
  ].join("\n");
}

function checkGrammarOffline(text: string): string {
  const fixes: string[] = [];
  let corrected = text;

  const typoMap: [RegExp, string, string][] = [
    [/\bteh\b/gi, "the", '"teh" → "the"'],
    [/\brecieve\b/gi, "receive", '"recieve" → "receive"'],
    [/\bseperate\b/gi, "separate", '"seperate" → "separate"'],
    [/\bdefinately\b/gi, "definitely", '"definately" → "definitely"'],
    [/\boccured\b/gi, "occurred", '"occured" → "occurred"'],
    [/\buntill\b/gi, "until", '"untill" → "until"'],
    [/\bwich\b/gi, "which", '"wich" → "which"'],
    [/\bthier\b/gi, "their", '"thier" → "their"'],
    [/\bbecuase\b/gi, "because", '"becuase" → "because"'],
    [/\balot\b/gi, "a lot", '"alot" → "a lot"'],
    [/\bi\b/g, "I", 'Lowercase "i" → "I"'],
  ];

  for (const [pattern, replacement, label] of typoMap) {
    if (pattern.test(corrected)) {
      corrected = corrected.replace(pattern, replacement);
      fixes.push(label);
    }
  }

  if (/ {2,}/.test(corrected)) {
    corrected = corrected.replace(/ {2,}/g, " ");
    fixes.push("Removed extra consecutive spaces");
  }

  if (/\b(\w+)\s+\1\b/i.test(corrected)) {
    corrected = corrected.replace(/\b(\w+)\s+\1\b/gi, "$1");
    fixes.push("Removed accidental repeated words");
  }

  if (/\s+([.,!?;:])/.test(corrected)) {
    corrected = corrected.replace(/\s+([.,!?;:])/g, "$1");
    fixes.push("Fixed spacing before punctuation");
  }

  corrected = corrected.replace(/(^|[.!?]\s+)([a-z])/g, (_, prefix, ch) => prefix + ch.toUpperCase());

  return [
    "### Corrected Text",
    corrected.trim(),
    "",
    "### Grammar & Style Audit",
    ...(fixes.length > 0
      ? fixes.map((f) => `- ${f}`)
      : ["- No spelling or spacing errors detected. Text formatting looks clean."]),
  ].join("\n");
}

function rewriteTextOffline(text: string, tone: string = "professional"): string {
  let result = text.replace(/\s+/g, " ").trim();
  const mode = tone.toLowerCase();

  // Tighten common wordy phrases
  result = result
    .replace(/\bin order to\b/gi, "to")
    .replace(/\bdue to the fact that\b/gi, "because")
    .replace(/\bat this point in time\b/gi, "now")
    .replace(/\bin the event that\b/gi, "if")
    .replace(/\bfor the purpose of\b/gi, "for")
    .replace(/\bvery\s+/gi, "")
    .replace(/\breally\s+/gi, "");

  result = result.charAt(0).toUpperCase() + result.slice(1);
  if (!/[.!?]$/.test(result)) result += ".";

  if (mode.includes("bullet")) {
    const items = splitSentences(result);
    return items.map((s) => `- ${s}`).join("\n");
  }

  if (mode.includes("concise") || mode.includes("short")) {
    return rankSentences(result, Math.max(1, Math.ceil(splitSentences(result).length * 0.6))).join(" ");
  }

  if (mode.includes("expand")) {
    const sentences = splitSentences(result);
    return sentences
      .map((s) => `${s} This ensures clarity, measurable consistency, and stronger alignment across every stakeholder involved.`)
      .join(" ");
  }

  return result;
}

function writeEmailOffline(prompt: string, tone: string = "professional"): string {
  const cleanPrompt = prompt.trim();
  const subject = getTopKeywords(cleanPrompt, 4).join(" ") || "Follow-Up & Next Steps";
  const isCasual = tone.toLowerCase().includes("casual") || tone.toLowerCase().includes("friendly");

  return [
    `**Subject:** ${subject}`,
    "",
    isCasual ? "Hi there," : "Dear Recipient,",
    "",
    isCasual
      ? `Hope you're having a great week! I wanted to reach out regarding ${cleanPrompt}.`
      : `I am writing to formally follow up regarding ${cleanPrompt}.`,
    "",
    "Could you please review the key details and let me know your thoughts or preferred timeline so we can coordinate next steps smoothly?",
    "",
    isCasual ? "Thanks so much," : "Best regards,",
    "[Your Name]",
  ].join("\n");
}

function explainTopicOffline(topic: string, level: string = "intermediate"): string {
  const clean = topic.trim();
  return [
    `### ${clean} (${level.charAt(0).toUpperCase() + level.slice(1)} Explanation)`,
    "",
    `**Overview:** ${clean} is a structured concept best understood by breaking it down into its core purpose, how its components interact, and how it applies in practice.`,
    "",
    "### Key Building Blocks",
    `- **Core Definition:** Identify what ${clean} solves and why it matters.`,
    "- **How It Works:** Trace the step-by-step inputs, rules, and outputs.",
    "- **Practical Application:** Connect the theory to a real-world workflow or example.",
    "",
    "### Study Tip",
    `Try summarizing **${clean}** in 2 plain sentences without jargon to verify complete understanding.`,
  ].join("\n");
}

export function runOfflinePdfChat(
  question: string,
  chunks: DocumentChunk[]
): AiResponsePayload {
  if (!chunks || chunks.length === 0) {
    return {
      success: true,
      result: "Please upload a PDF first so I can search its pages offline and cite exact answers.",
      pageReferences: [],
      provider: "workonline-offline-ai",
      model: "offline-rag-v1",
    };
  }

  const qTerms = tokenizeWords(question);
  const scored = chunks
    .map((chunk) => {
      const lower = chunk.text.toLowerCase();
      let score = 0;
      for (const term of qTerms) {
        const matches = lower.split(term).length - 1;
        score += matches * 2;
      }
      if (lower.includes(question.toLowerCase().trim())) {
        score += 10;
      }
      return { chunk, score };
    })
    .sort((a, b) => b.score - a.score);

  const topMatches = scored.filter((s) => s.score > 0).slice(0, 3);
  const chosen = topMatches.length > 0 ? topMatches.map((m) => m.chunk) : chunks.slice(0, 2);
  const pageRefs = Array.from(new Set(chosen.map((c) => c.pageNumber))).sort((a, b) => a - b);

  const answerLines = chosen.map((c) => {
    const bestSentences = rankSentences(c.text, 2).join(" ") || c.text.slice(0, 260);
    return `- **[Page ${c.pageNumber}]** ${bestSentences}`;
  });

  return {
    success: true,
    result: [
      topMatches.length > 0
        ? `Based on the document content (Pages ${pageRefs.join(", ")}), here are the most relevant findings:`
        : `Here are key excerpts from the beginning of your document:`,
      "",
      ...answerLines,
    ].join("\n"),
    pageReferences: pageRefs,
    provider: "workonline-offline-ai",
    model: "offline-rag-v1",
  };
}

export function runOfflineAiTask(payload: AiRequestPayload): AiResponsePayload {
  const rawInput = (payload.context || payload.prompt || "").trim();
  if (!rawInput) {
    return {
      success: false,
      error: "Please enter text or upload a document first.",
      code: "INVALID_REQUEST",
    };
  }

  let result = "";
  switch (payload.task) {
    case "summarize":
      result = summarizeOffline(rawInput, payload.options?.summaryFormat || "bullets");
      break;
    case "generate_notes":
      result = generateNotesOffline(
        rawInput,
        payload.options?.mode,
        payload.options?.difficulty || "detailed"
      );
      break;
    case "generate_quiz":
      result = generateQuizOffline(
        rawInput,
        payload.options?.mode || "Study Topic",
        payload.options?.questionCount || 5,
        payload.options?.difficulty || "medium",
        payload.options?.summaryFormat || "multiple_choice"
      );
      break;
    case "generate_flashcards":
      result = generateFlashcardsOffline(
        rawInput,
        payload.options?.mode || "Study Concepts",
        payload.options?.questionCount || 8
      );
      break;
    case "analyze_resume":
      result = analyzeResumeOffline(rawInput, payload.options?.mode || "");
      break;
    case "write_email":
      result = writeEmailOffline(rawInput, payload.options?.tone || "professional");
      break;
    case "check_grammar":
      result = checkGrammarOffline(rawInput);
      break;
    case "rewrite_text":
      result = rewriteTextOffline(rawInput, payload.options?.tone || payload.options?.mode || "professional");
      break;
    case "explain_topic":
      result = explainTopicOffline(rawInput, payload.options?.explanationLevel || "intermediate");
      break;
    case "pdf_chat":
      return runOfflinePdfChat(payload.prompt, payload.documentChunks || []);
    case "general_chat":
    default: {
      const lower = payload.prompt.toLowerCase();
      if (lower.includes("summar")) {
        result = summarizeOffline(payload.context || payload.prompt, "bullets");
      } else if (lower.includes("grammar") || lower.includes("fix")) {
        result = checkGrammarOffline(payload.context || payload.prompt);
      } else if (lower.includes("expand")) {
        result = rewriteTextOffline(payload.context || payload.prompt, "expand");
      } else if (lower.includes("rewrite") || lower.includes("concise")) {
        result = rewriteTextOffline(payload.context || payload.prompt, lower);
      } else {
        result = summarizeOffline(payload.context || payload.prompt, "short");
      }
      break;
    }
  }

  return {
    success: true,
    result,
    provider: "workonline-offline-ai",
    model: "offline-engine-v1",
  };
}
