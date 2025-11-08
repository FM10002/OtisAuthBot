const fetch = require('node-fetch');
const fs = require('fs-extra');
const path = require('path');

// File to store the last video ID
const STORAGE_FILE = path.join(__dirname, 'youtube_video_cache.json');

module.exports = async (client) => {
    const CHANNEL_ID = '1354246934679781501';
    const YOUTUBE_CHANNEL_URL = 'https://www.youtube.com/@trektrendy/videos';

    // Load last video ID from file (or create file if it doesn't exist)
    let lastVideoId = await loadLastVideoId();

    const checkForNewVideo = async () => {
        try {
            console.log('Checking for new videos...');
            const res = await fetch(YOUTUBE_CHANNEL_URL);
            const html = await res.text();

            // Find the first/latest video ID in the page
            const videoIdMatch = html.match(/"videoId":"([^"]+)"/);
            if (!videoIdMatch) {
                console.log('No video ID found in page');
                return;
            }

            const currentVideoId = videoIdMatch[1];
            
            // If same as last video, do nothing
            if (currentVideoId === lastVideoId) {
                console.log('No new videos found');
                return;
            }

            // NEW VIDEO DETECTED!
            console.log(`New video detected! ID: ${currentVideoId}`);
            lastVideoId = currentVideoId;
            await saveLastVideoId(currentVideoId);
            
            const videoUrl = `https://www.youtube.com/watch?v=${currentVideoId}`;
            const channel = await client.channels.fetch(CHANNEL_ID);

            const alertMessage = `
@everyone
# 📣🚨🚨CODE RED🚨🚨📣🚨🚨CODE RED🚨🚨📣

# THIS IS NOT A DRILL, TREK TRENDY HAS POSTED A VIDEO. PLEASE LOOK AT IT IMMEDIATELY.

${videoUrl}
            `;

            await channel.send(alertMessage);
            console.log('Trek Trendy alert sent!');

        } catch (error) {
            console.error('YouTube Check Error:', error);
        }
    };

    // Helper functions to persist the video ID
    async function loadLastVideoId() {
        try {
            await fs.ensureFile(STORAGE_FILE);
            const data = await fs.readJson(STORAGE_FILE, { throws: false });
            return data?.lastVideoId || null;
        } catch (error) {
            console.error('Error loading last video ID:', error);
            return null;
        }
    }

    async function saveLastVideoId(videoId) {
        try {
            await fs.writeJson(STORAGE_FILE, { lastVideoId: videoId });
        } catch (error) {
            console.error('Error saving last video ID:', error);
        }
    }

    // Start checking
    client.once('ready', () => {
        console.log('YouTube video checker initialized!');
        checkForNewVideo(); // Immediate check on startup
        setInterval(checkForNewVideo, 5 * 60 * 1000); // Check every 5 minutes
    });
};