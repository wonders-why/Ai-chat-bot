const readline = require('readline');
const fs = require('fs');
const path = require('path');
const { sendMessage } = require('./groqClient');
const { loadPersona } = require('./personaLoader');
const ConversationManager = require('./conversationManager');
const memoryManager = require('./memoryManager');
const { assemble } = require('./promptAssembler');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

const HISTORY_DIR = path.join(__dirname, 'history');
if (!fs.existsSync(HISTORY_DIR)) {
    fs.mkdirSync(HISTORY_DIR, { recursive: true });
}

let currentCharacter = null;
let personaPrompt = null;
let messageCounter = 0;
const convManager = new ConversationManager();

function saveHistory() {
    if(!currentCharacter) return;
    const historyPath = path.join(HISTORY_DIR, `${currentCharacter}_history.json`);
    try {
        fs.writeFileSync(historyPath, JSON.stringify(convManager.getMessages(), null, 2), 'utf8');
    } catch(err) {
        console.error("Error saving history:", err);
    }
}

async function handleCommand(input) {
    if (input === '/exit') {
        process.stdout.write("\nGoodbye!\n");
        saveHistory();
        process.exit(0);
    } else if (input.startsWith('/remember ')) {
        const fact = input.replace('/remember ', '').trim();
        memoryManager.addFact(currentCharacter, fact);
        process.stdout.write(`\n[Saved memory: ${fact}]\n`);
        return true;
    } else if (input === '/memories') {
        const facts = memoryManager.getAllFacts(currentCharacter);
        process.stdout.write(`\n--- Memories ---\n${facts}\n----------------\n`);
        return true;
    } else if (input === '/clear') {
        convManager.initialise(personaPrompt, memoryManager.getAllFacts(currentCharacter));
        saveHistory();
        process.stdout.write(`\n[Session history cleared]\n`);
        return true;
    } else if (input.startsWith('/character ')) {
        const newChar = input.replace('/character ', '').trim();
        await loadCharacter(newChar);
        return true;
    } else if (input === '/help') {
        process.stdout.write(`
--- Available Commands ---
/exit - Close the application cleanly
/remember [fact] - Save a new memory fact
/memories - View saved memory facts
/clear - Clear short-term session history
/character [name] - Switch character mid-session
/help - Show this help
--------------------------
`);
        return true;
    }
    
    return false; // not a command
}

async function loadCharacter(name) {
    const pPrompt = loadPersona(name);
    if (!pPrompt) {
        process.stdout.write(`\n[Failed to load character: ${name}]\n`);
        return false;
    }
    
    currentCharacter = name;
    personaPrompt = pPrompt;
    
    const memoriesText = memoryManager.getAllFacts(currentCharacter);
    convManager.initialise(personaPrompt, memoriesText);
    
    process.stdout.write(`\n=================================\n`);
    process.stdout.write(`   Now chatting with ${name}\n`);
    process.stdout.write(`=================================\n\n`);
    return true;
}

async function chatLoop() {
    rl.question(`You: `, async (input) => {
        if (!input.trim()) {
            chatLoop();
            return;
        }

        const isCommand = await handleCommand(input);
        
        if (isCommand) {
            chatLoop();
            return;
        }

        convManager.addUserMessage(input);
        
        // Assemble final messages array for Groq
        const assembledMessages = assemble(personaPrompt, currentCharacter, [...convManager.getMessages()]);
        
        process.stdout.write(`${currentCharacter}: `);
        
        try {
            const stream = await sendMessage(assembledMessages);
            let fullReply = "";
            
            for await (const chunk of stream) {
                const text = chunk.choices[0]?.delta?.content || "";
                process.stdout.write(text);
                fullReply += text;
            }
            
            process.stdout.write('\n'); // newline after stream finishes
            convManager.addAssistantMessage(fullReply);
            saveHistory();

            messageCounter++;
            if (messageCounter >= 5) {
                // Determine the last 10 messages (or fewer if we don't have 10)
                const messagesSnapshot = convManager.getMessages();
                // Filter out system prompt for the extraction
                const historyForExtraction = messagesSnapshot.filter(m => m.role !== 'system').slice(-10);
                
                // Fire and forget
                memoryManager.autoExtract(currentCharacter, historyForExtraction).then(newFactsCount => {
                    if (newFactsCount > 0) {
                        process.stdout.write(`\n\x1b[2m[System: ${newFactsCount} new memor${newFactsCount === 1 ? 'y' : 'ies'} saved quietly.]\x1b[0m\n`);
                        // Need to reload the memory state quietly for next generation
                        const updatedMemoriesText = memoryManager.getAllFacts(currentCharacter);
                        assemble(personaPrompt, currentCharacter, convManager.getMessages());
                    }
                });
                messageCounter = 0;
            }

        } catch(err) {
            process.stdout.write(`\n[Error communicating with Groq: ${err.message}]\n`);
            // we remove the last user message so we can retry if we wanted to
            convManager.messages.pop(); 
        }

        chatLoop();
    });
}

function start() {
    rl.question('Which character do you want to talk to? ', async (name) => {
        const success = await loadCharacter(name.trim());
        if (success) {
            chatLoop();
        } else {
            console.log("\nPlease ensure the persona file exists in the /personas folder and try again.");
            start();
        }
    });
}

start();
