const fs = require('fs');
const path = require('path');
const { Groq } = require('groq-sdk');
require('dotenv').config();

const MEMORY_DIR = path.join(__dirname, 'memory');

// Ensure memory directory exists
if (!fs.existsSync(MEMORY_DIR)) {
    fs.mkdirSync(MEMORY_DIR, { recursive: true });
}

function getMemoryFilePath(characterName) {
    return path.join(MEMORY_DIR, `${characterName}.json`);
}

function loadMemories(characterName) {
    const filePath = getMemoryFilePath(characterName);
    if (!fs.existsSync(filePath)) {
        return [];
    }
    
    try {
        const data = fs.readFileSync(filePath, 'utf8');
        return JSON.parse(data);
    } catch (error) {
        console.error("Error loading memories:", error);
        return [];
    }
}

function saveMemories(characterName, facts) {
    const filePath = getMemoryFilePath(characterName);
    try {
        fs.writeFileSync(filePath, JSON.stringify(facts, null, 2), 'utf8');
    } catch (error) {
        console.error("Error saving memories:", error);
    }
}

function addFact(characterName, fact) {
    const facts = loadMemories(characterName);
    if(!facts.includes(fact)){
         facts.push(fact);
         saveMemories(characterName, facts);
    }
}

function getAllFacts(characterName) {
    const facts = loadMemories(characterName);
    if (facts.length === 0) {
        return "- Nothing yet.";
    }
    return facts.map(f => `- ${f}`).join('\n');
}

async function autoExtract(characterName, last10Messages) {
    try {
        const client = new Groq({
            apiKey: process.env.GROQ_API_KEY,
        });

        const extractionPrompt = `You are a memory extraction assistant. Read the following conversation and identify any facts worth remembering long-term about the user. Focus on: their name if mentioned, where they live, what they do, what they are going through emotionally, their preferences and interests, important life events they mentioned, things they are working on, how they are feeling about specific things in their life. Return your answer as a raw JSON array of short clear fact strings. Each fact should be one sentence. If nothing is worth saving return an empty array. Do not return anything except the JSON array — no explanation, no preamble, just the array.

Conversation:
${last10Messages.map(m => `${m.role}: ${m.content}`).join('\n')}`;

        const completion = await client.chat.completions.create({
            model: "llama-3.3-70b-versatile",
            messages: [{ role: "system", content: extractionPrompt }],
            temperature: 0.1, // Highly deterministic 
        });

        const responseText = completion.choices[0]?.message?.content || "[]";
        
        // Attempt to parse the array, handling potential wrapping from the LLM just in case
        let extractedFacts = [];
        try {
             // Find the array brackets if the LLM hallucinated extra text
             const startIdx = responseText.indexOf('[');
             const endIdx = responseText.lastIndexOf(']') + 1;
             const jsonString = responseText.slice(startIdx, endIdx);
             extractedFacts = JSON.parse(jsonString);
        } catch (parseError) {
             console.log("\n[Silent Memory Extraction Error: Failed to parse JSON array]");
             return 0;
        }

        if (!Array.isArray(extractedFacts) || extractedFacts.length === 0) {
            return 0;
        }

        const existingFacts = loadMemories(characterName);
        let addedCount = 0;

        for (const fact of extractedFacts) {
            // Simple duplicate check string match
            const exists = existingFacts.some(existingFact => existingFact.includes(fact) || fact.includes(existingFact));
            if (!exists) {
                existingFacts.push(fact);
                addedCount++;
            }
        }

        if (addedCount > 0) {
            saveMemories(characterName, existingFacts);
        }

        return addedCount;
    } catch (err) {
        // We log silently so it doesn't interrupt the standard chat workflow
        console.log(`\n\x1b[2m[Silent Memory Extraction Error: API failure - ${err.message}]\x1b[0m`);
        return 0;
    }
}

module.exports = {
    loadMemories,
    saveMemories,
    addFact,
    getAllFacts,
    autoExtract
};
