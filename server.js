const express = require('express');
const path = require('path');
const fs = require('fs');
const { loadPersona } = require('./personaLoader');
const ConversationManager = require('./conversationManager');
const memoryManager = require('./memoryManager');
const { assemble } = require('./promptAssembler');
const { sendMessage } = require('./groqClient');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const HISTORY_DIR = path.join(__dirname, 'history');
if (!fs.existsSync(HISTORY_DIR)) fs.mkdirSync(HISTORY_DIR, { recursive: true });

// Store per-session state (keyed by character name for simplicity)
const sessions = {};

function getSession(characterName) {
    if (!sessions[characterName]) {
        sessions[characterName] = {
            convManager: new ConversationManager(),
            messageCounter: 0,
            initialized: false,
        };
    }
    return sessions[characterName];
}

function saveHistory(characterName, convManager) {
    const historyPath = path.join(HISTORY_DIR, `${characterName}_history.json`);
    try {
        fs.writeFileSync(historyPath, JSON.stringify(convManager.getMessages(), null, 2), 'utf8');
    } catch (err) {
        console.error('Error saving history:', err);
    }
}

// GET /api/personas — list available personas
app.get('/api/personas', (req, res) => {
    const personasDir = path.join(__dirname, 'personas');
    try {
        const files = fs.readdirSync(personasDir)
            .filter(f => f.endsWith('.json'))
            .map(f => f.replace('.json', ''));
        res.json({ personas: files });
    } catch (err) {
        res.status(500).json({ error: 'Could not read personas directory' });
    }
});

// POST /api/start — initialize a session with a character
app.post('/api/start', (req, res) => {
    const { character } = req.body;
    if (!character) return res.status(400).json({ error: 'Character name required' });

    const personaPrompt = loadPersona(character);
    if (!personaPrompt) return res.status(404).json({ error: `Persona "${character}" not found` });

    const session = getSession(character);
    const memoriesText = memoryManager.getAllFacts(character);
    session.convManager.initialise(personaPrompt, memoriesText);
    session.messageCounter = 0;
    session.initialized = true;
    session.personaPrompt = personaPrompt;

    res.json({ success: true, character, memoriesText });
});

// GET /api/memories/:character — get memories
app.get('/api/memories/:character', (req, res) => {
    const { character } = req.params;
    const facts = memoryManager.loadMemories(character);
    res.json({ facts });
});

// POST /api/remember — manually save a memory
app.post('/api/remember', (req, res) => {
    const { character, fact } = req.body;
    if (!character || !fact) return res.status(400).json({ error: 'character and fact required' });
    memoryManager.addFact(character, fact);
    res.json({ success: true });
});

// POST /api/chat — streaming chat endpoint (SSE)
app.post('/api/chat', async (req, res) => {
    const { character, message } = req.body;
    if (!character || !message) return res.status(400).json({ error: 'character and message required' });

    const session = getSession(character);
    if (!session.initialized) {
        return res.status(400).json({ error: 'Session not initialized. Call /api/start first.' });
    }

    // Set SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    session.convManager.addUserMessage(message);
    const assembledMessages = assemble(session.personaPrompt, character, [...session.convManager.getMessages()]);

    try {
        const stream = await sendMessage(assembledMessages);
        let fullReply = '';

        for await (const chunk of stream) {
            const text = chunk.choices[0]?.delta?.content || '';
            if (text) {
                fullReply += text;
                res.write(`data: ${JSON.stringify({ token: text })}\n\n`);
            }
        }

        session.convManager.addAssistantMessage(fullReply);
        saveHistory(character, session.convManager);

        session.messageCounter++;
        if (session.messageCounter >= 5) {
            const messagesSnapshot = session.convManager.getMessages();
            const historyForExtraction = messagesSnapshot.filter(m => m.role !== 'system').slice(-10);
            memoryManager.autoExtract(character, historyForExtraction).then(newFactsCount => {
                if (newFactsCount > 0) {
                    console.log(`[Memory] ${newFactsCount} new memories saved for ${character}`);
                }
            });
            session.messageCounter = 0;
        }

        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        res.end();

    } catch (err) {
        res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`);
        res.end();
    }
});

// Serve frontend for all other routes
app.get('{*path}', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = 3000;
app.listen(PORT, () => {
    console.log(`\n🚀 Chatbot Web UI running at http://localhost:${PORT}\n`);
});
