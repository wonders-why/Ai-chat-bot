const { Groq } = require('groq-sdk');
require('dotenv').config();

const client = new Groq({
    apiKey: process.env.GROQ_API_KEY,
});

async function sendMessage(messages) {
    try {
        const stream = await client.chat.completions.create({
            model: "llama-3.3-70b-versatile",
            messages: messages,
            stream: true,
            temperature: 0.9,
            max_tokens: 1024
        });
        return stream;
    } catch (error) {
        console.error("Error connecting to Groq:", error);
        throw error;
    }
}

module.exports = { sendMessage };
