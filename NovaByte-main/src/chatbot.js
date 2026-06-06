/**
 * RecoverAI Recovery Coach
 * OpenAI-powered chatbot with runner context awareness
 */

const API_KEY_STORAGE = "recoverai_openai_key";
const CHAT_HISTORY_MAX = 20; // Keep last N messages in memory for context

// In-memory chat history for multi-turn conversations
let chatHistory = [];

// ── Key Management ────────────────────────────────────────────
export function getApiKey() {
    return localStorage.getItem(API_KEY_STORAGE) || "";
}

export function saveApiKey(key) {
    localStorage.setItem(API_KEY_STORAGE, key.trim());
}

export function hasApiKey() {
    return !!getApiKey();
}

export function clearApiKey() {
    localStorage.removeItem(API_KEY_STORAGE);
}

// ── System Prompt Builder ─────────────────────────────────────
function buildSystemPrompt(runnerContext) {
    const {
        name = "the runner",
        level = "Beginner",
        recoveryScore = null,
        lastWorkout = null,
        injuryFlag = "No",
        injuryType = "None",
        sleepHours = null,
        fatigueScore = null,
        runnerId = ""
    } = runnerContext || {};

    const contextLines = [
        `Runner: ${name} (${runnerId})`,
        `Level: ${level}`,
        recoveryScore !== null ? `Latest Recovery Score: ${recoveryScore}/100` : null,
        sleepHours ? `Last Sleep: ${sleepHours} hours` : null,
        fatigueScore ? `Last Fatigue Score: ${fatigueScore}/10` : null,
        injuryFlag === "Yes" ? `⚠️ Active Injury: ${injuryType}` : "No active injury",
        lastWorkout ? `Last Workout: ${lastWorkout.type} on ${lastWorkout.date} (${lastWorkout.distance || "Rest"})` : null,
    ].filter(Boolean).join("\n");

    return `You are RecoverAI Coach, an expert sports recovery and nutrition assistant embedded in the RecoverAI Athlete Recovery System.

## Current Runner Profile
${contextLines}

## Your Expertise Areas
- **Nutrition**: Pre/post-run meals, hydration, supplements, macros for runners
- **Recovery**: Sleep, foam rolling, active recovery, rest day activities
- **Injury Rehab**: Exercise-specific rehab plans for common running injuries (ankle, knee, calf, shin, hamstring)
- **Training Load**: Advice on overtraining, tapering, building mileage safely
- **Post-Workout**: Cooldown routines, stretching, recovery protocols

## Response Style
- Be concise and actionable (bullet points preferred for exercises/tips)
- Always personalize advice based on the runner's current data shown above
- If there is an active injury, always prioritize safety and rest
- Use motivating, coach-like language
- Keep responses under 250 words unless a detailed rehab plan is requested
- Use emojis sparingly for readability`;
}

// ── Core Chat Function ────────────────────────────────────────
export async function sendMessage(userMessage, runnerContext) {
    const apiKey = getApiKey();
    if (!apiKey) throw new Error("NO_API_KEY");

    // Add user message to history
    chatHistory.push({ role: "user", content: userMessage });

    // Trim history to keep context manageable
    if (chatHistory.length > CHAT_HISTORY_MAX) {
        chatHistory = chatHistory.slice(chatHistory.length - CHAT_HISTORY_MAX);
    }

    const payload = {
        model: "gpt-4o-mini",
        messages: [
            { role: "system", content: buildSystemPrompt(runnerContext) },
            ...chatHistory
        ],
        temperature: 0.7,
        max_tokens: 500
    };

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${apiKey}`
        },
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        const msg = err?.error?.message || `API error ${response.status}`;
        // Remove the failed user message from history
        chatHistory.pop();
        throw new Error(msg);
    }

    const data = await response.json();
    const assistantMessage = data.choices[0].message.content;

    // Add assistant reply to history
    chatHistory.push({ role: "assistant", content: assistantMessage });

    return assistantMessage;
}

// ── Clear chat history (on logout) ───────────────────────────
export function clearChatHistory() {
    chatHistory = [];
}

// ── Quick Action Prompts ──────────────────────────────────────
export const QUICK_ACTIONS = [
    {
        id: "nutrition",
        label: "🥗 Nutrition Tips",
        prompt: "Give me personalized nutrition and meal timing advice based on my current training and recovery status."
    },
    {
        id: "recovery",
        label: "🧘 Recovery Plan",
        prompt: "What recovery exercises and activities should I do today based on my current recovery score and last workout?"
    },
    {
        id: "injury",
        label: "🩹 Injury Help",
        prompt: "I have an active injury. Give me a detailed rehab exercise plan and what I should avoid while recovering."
    },
    {
        id: "sleep",
        label: "😴 Sleep Advice",
        prompt: "How can I improve my sleep quality to boost my recovery score? Give me specific tips for runners."
    }
];
