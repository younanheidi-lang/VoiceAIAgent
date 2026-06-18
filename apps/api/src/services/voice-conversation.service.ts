import type { VoiceAgentPrompt } from "@prisma/client";
import { containsSensitiveCredential, redactSensitiveText, sensitiveDataWarning } from "../lib/security";

type VoiceReplyInput = {
  prompt: VoiceAgentPrompt | null;
  customerSpeech?: string | null;
  turn: number;
};

export type VoiceReply = {
  customerTranscript: string;
  aiTranscript: string;
  shouldEnd: boolean;
  sensitiveCredentialDetected: boolean;
};

export function generateVoiceAgentReply(input: VoiceReplyInput): VoiceReply {
  const rawSpeech = input.customerSpeech?.trim() ?? "";
  const customerTranscript = redactSensitiveText(rawSpeech) ?? "";
  const sensitiveCredentialDetected = containsSensitiveCredential(rawSpeech);
  const fallback =
    input.prompt?.fallbackMessage ??
    "I am sorry, I could not hear that clearly. Please share a brief non-sensitive summary of how we can help.";

  if (!rawSpeech) {
    return {
      customerTranscript,
      aiTranscript: fallback,
      shouldEnd: false,
      sensitiveCredentialDetected: false
    };
  }

  if (sensitiveCredentialDetected) {
    return {
      customerTranscript,
      aiTranscript: `${sensitiveDataWarning} I have redacted that information. Please continue with only a brief description of the issue.`,
      shouldEnd: false,
      sensitiveCredentialDetected: true
    };
  }

  if (isEndingConversation(rawSpeech)) {
    return {
      customerTranscript,
      aiTranscript: "Thank you for calling Customer Support Team. I have noted your message. Our team will follow up if needed. Goodbye.",
      shouldEnd: true,
      sensitiveCredentialDetected: false
    };
  }

  const departmentHint = classifyDepartment(rawSpeech, input.prompt);
  const nextStep = input.prompt?.transferInstruction?.trim()
    ? input.prompt.transferInstruction.trim()
    : "I will keep this in the support queue for the right team to review.";
  const promptFocus = summarizePromptFocus(input.prompt);

  const aiTranscript = [
    `Thank you. I understand this is related to ${departmentHint}.`,
    promptFocus,
    nextStep,
    input.turn >= 4
      ? "I have enough detail to save this for the team."
      : "Please share one more brief detail, without OTPs, passwords, card numbers, UPI PINs, or banking credentials."
  ]
    .filter(Boolean)
    .join(" ");

  return {
    customerTranscript,
    aiTranscript,
    shouldEnd: input.turn >= 4,
    sensitiveCredentialDetected: false
  };
}

function classifyDepartment(speech: string, prompt: VoiceAgentPrompt | null) {
  const text = speech.toLowerCase();
  if (/complaint|angry|escalat|not working|broken|delay|issue|problem/.test(text)) return "a complaint or support issue";
  if (/bill|invoice|payment|refund|charge/.test(text)) return "billing";
  if (/sales|price|quote|proposal|demo|plan/.test(text)) return "sales";
  if (/technical|website|app|login|bug|automation|ai/.test(text)) return "technical support";
  return prompt?.departmentId ? "your selected department" : "general customer support";
}

function summarizePromptFocus(prompt: VoiceAgentPrompt | null) {
  if (!prompt) {
    return "";
  }

  return `I will handle this in a ${prompt.tone.toLowerCase()} manner using the active ${prompt.title} support script.`;
}

function isEndingConversation(speech: string) {
  return /\b(?:bye|goodbye|thank you|thanks|that is all|that's all|no more|nothing else)\b/i.test(speech);
}
