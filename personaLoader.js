const fs = require('fs');
const path = require('path');

function loadPersona(characterName) {
    try {
        const filePath = path.join(__dirname, 'personas', `${characterName}.json`);
        
        if (!fs.existsSync(filePath)) {
            throw new Error(`Persona file for ${characterName} not found.`);
        }

        const data = fs.readFileSync(filePath, 'utf8');
        const character = JSON.parse(data);

        // Build the system prompt naturally by looping through all fields dynamically
        let prompt = "";
        
        for (const [key, value] of Object.entries(character)) {
             // Format the output by replacing underscores with spaces and capitalizing
            const formattedKey = key.replace(/_/g, ' ')
               .replace(/\b\w/g, c => c.toUpperCase());
               
            prompt += `${formattedKey}: ${value}\n\n`;
        }

        return prompt.trim();
    } catch (error) {
        console.error("Error loading persona:", error);
        return null; // Gracefully handle errors
    }
}

module.exports = { loadPersona };
