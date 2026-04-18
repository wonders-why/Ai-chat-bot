class ConversationManager {
    constructor() {
        this.messages = [];
    }

    initialise(personaPrompt, memoriesText) {
        this.messages = [];
        const systemMessage = personaPrompt + "\n\nWhat you remember about this person:\n" + memoriesText;
        this.messages.push({ role: "system", content: systemMessage });
    }

    addUserMessage(text) {
        this.messages.push({ role: "user", content: text });
        this.trim();
    }

    addAssistantMessage(text) {
        this.messages.push({ role: "assistant", content: text });
        this.trim();
    }

    getMessages() {
        return this.messages;
    }

    trim() {
        // Keep system prompt at index 0, and ensure we don't exceed ~30 messages to avoid context window limit issues
        const maxMessages = 30;
        if (this.messages.length > maxMessages) {
            // Remove the oldest user-assistant pair (index 1 and 2)
            // System prompt is always at index 0. We trim from position 1.
            let itemsToRemove = this.messages.length - maxMessages;
             // Try to remove in pairs if possible
            if (itemsToRemove > 0) {
               this.messages.splice(1, itemsToRemove);
            }
        }
    }
}

module.exports = ConversationManager;
