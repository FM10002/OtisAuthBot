const { Client, GatewayIntentBits } = require('discord.js');
const express = require('express');
const fs = require('fs');
const axios = require('axios');
const path = require('path');

const config = JSON.parse(fs.readFileSync('config.json', 'utf8'));
const tokensFile = 'tokens.json';
const client = new Client({
    intents: [
        GatewayIntentBits.Guilds, // Required for general guild interactions
        GatewayIntentBits.GuildMembers, // Required to manage members
        GatewayIntentBits.GuildMessages, // Required to read messages
        GatewayIntentBits.MessageContent // Required to read message content for commands like "!joinall"
    ]
});

const app = express();

const CLIENT_ID = config.client_id;
const CLIENT_SECRET = config.client_secret;
const REDIRECT_URI = config.redirect_uri;
const BOT_TOKEN = config.bot_token;

let tokens = {};
if (fs.existsSync(tokensFile)) {
    tokens = JSON.parse(fs.readFileSync(tokensFile, 'utf8'));
}

// OAuth2 Authorization Link
app.get('/authorize', (req, res) => {
    const authUrl = `https://discord.com/api/oauth2/authorize?client_id=${CLIENT_ID}&response_type=code&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&scope=identify+guilds.join`;
    res.redirect(authUrl);
});

app.get('/callback', async (req, res) => {
    console.log('Query params:', req.query); // Debugging

    const code = req.query.code;
    if (!code) {
        return res.send('No code provided. Please ensure you authorized the bot correctly.');
    }

    try {
        const tokenResponse = await axios.post('https://discord.com/api/oauth2/token', new URLSearchParams({
            client_id: CLIENT_ID,
            client_secret: CLIENT_SECRET,
            grant_type: 'authorization_code',
            code,
            redirect_uri: REDIRECT_URI,
        }), {
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
        });

        console.log('Token response:', tokenResponse.data);

        const userData = await axios.get('https://discord.com/api/users/@me', {
            headers: { Authorization: `Bearer ${tokenResponse.data.access_token}` }
        });

        console.log('User data:', userData.data);

        tokens[userData.data.id] = tokenResponse.data;
        fs.writeFileSync(tokensFile, JSON.stringify(tokens, null, 2));
        res.send('Authorization successful!');
    } catch (err) {
        console.error('OAuth2 Error:', err.response?.data || err.message);
        res.send('Authorization failed.');
    }
});

// Refresh Tokens Periodically
setInterval(async () => {
    for (const userId in tokens) {
        if (Date.now() >= tokens[userId].expires_in * 1000) {
            try {
                const refreshResponse = await axios.post('https://discord.com/api/oauth2/token', new URLSearchParams({
                    client_id: CLIENT_ID,
                    client_secret: CLIENT_SECRET,
                    grant_type: 'refresh_token',
                    refresh_token: tokens[userId].refresh_token,
                }), {
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
                });
                tokens[userId] = refreshResponse.data;
            } catch (err) {
                console.error(`Failed to refresh token for ${userId}:`, err);
            }
        }
    }
    fs.writeFileSync(tokensFile, JSON.stringify(tokens, null, 2));
}, 60000);

client.on('messageCreate', async (message) => {
    if (message.content === '!joinall') {
        console.log(`!joinall command received from ${message.author.username}`);

        if (!message.member.permissions.has('ADMINISTRATOR')) {
            console.log('User is not an admin.');
            return message.channel.send("You don't have permission to use this command.");
        }

        let successCount = 0;
        let failCount = 0;

        for (const userId in tokens) {
            try {
                console.log(`Attempting to add ${userId} to the server...`);
                await axios.put(
                    `https://discord.com/api/guilds/${message.guild.id}/members/${userId}`,
                    { access_token: tokens[userId].access_token },
                    { headers: { Authorization: `Bot ${BOT_TOKEN}`, 'Content-Type': 'application/json' } }
                );
                message.channel.send(`✅ Successfully added <@${userId}> to the server.`);
                successCount++;
            } catch (err) {
                console.error(`❌ Failed to add ${userId}:`, err.response?.data || err.message);
                failCount++;
            }
        }

        message.channel.send(`Finished! ✅ ${successCount} members added, ❌ ${failCount} failed.`);
    }
    
    if (message.content.startsWith('!join ')) {
        const userId = message.content.split(' ')[1];
        if (!userId) {
            return message.channel.send('Please provide a valid user ID.');
        }

        console.log(`!join command received from ${message.author.username} for user ID: ${userId}`);

        if (!message.member.permissions.has('ADMINISTRATOR')) {
            console.log('User is not an admin.');
            return message.channel.send("You don't have permission to use this command.");
        }

        if (!tokens[userId]) {
            return message.channel.send('User ID not found in the tokens database.');
        }

        try {
            console.log(`Attempting to add ${userId} to the server...`);
            await axios.put(
                `https://discord.com/api/guilds/${message.guild.id}/members/${userId}`,
                { access_token: tokens[userId].access_token },
                { headers: { Authorization: `Bot ${BOT_TOKEN}`, 'Content-Type': 'application/json' } }
            );
            message.channel.send(`✅ Successfully added <@${userId}> to the server.`);
        } catch (err) {
            console.error(`❌ Failed to add ${userId}:`, err.response?.data || err.message);
            message.channel.send(`❌ Failed to add <@${userId}>.`);
        }
    }
});

// Load all scripts from the scripts folder
fs.readdirSync('./scripts').forEach(file => {
    if (file.endsWith('.js')) {
        const scriptPath = path.join(__dirname, 'scripts', file);
        const script = require(scriptPath);
        if (typeof script === 'function') {
            script(client); // pass client to the script
        }
    }
});

client.login(BOT_TOKEN);
app.listen(4012, () => console.log('OAuth server running on port 3000'));
