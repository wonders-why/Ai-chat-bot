const memoryManager = require('./memoryManager');

function assemble(personaPrompt, characterName, messagesArray) {
    // get updated memories as text
    const memoriesText = memoryManager.getAllFacts(characterName);
    
    // build the new system prompt
    const systemPrompt = personaPrompt + "\n\nWhat you remember about this person:\n" + memoriesText;
    
    // Replace the existing system prompt at index 0 (if it exists)
    if(messagesArray.length > 0 && messagesArray[0].role === 'system'){
        messagesArray[0].content = systemPrompt;
    } else {
        messagesArray.unshift({ role: 'system', content: systemPrompt});
    }

    return messagesArray;
}

module.exports = { assemble };
