const express = require('express');
const cors = require('cors');
const path = require('path');
const { MongoClient } = require('mongodb');
const app = express();

const PUBLIC_PATH = path.join(__dirname, 'public');
console.log('📁 Serving files from:', PUBLIC_PATH);

// MONGODB CONFIGURATION
const MONGODB_URI = 'mongodb://127.0.0.1:27017';
const DB_NAME = 'women_safety_sos';
let db, sosEventsCollection;

async function connectDB() {
    try {
        const client = new MongoClient(MONGODB_URI);
        await client.connect();
        db = client.db(DB_NAME);
        sosEventsCollection = db.collection('sos_events');
        console.log('✅ Connected to MongoDB');
    } catch (error) {
        console.error('❌ MongoDB Error:', error.message);
    }
}

// TELEGRAM CONFIGURATION
const TELEGRAM_CONFIG = {
    FAMILY: {
        botToken: '8605991602:AAGZ1AwxhilHtC_hEqmapX1sYfxhFNyyO3w',
        chatId: '2132826269'
    },
    POLICE: {
        botToken: '8605991602:AAGZ1AwxhilHtC_hEqmapX1sYfxhFNyyO3w',
        chatId: '2132826269'
    }
};

app.use(cors());
app.use(express.json());
app.use(express.static(PUBLIC_PATH));

const USER_BEHAVIORS = {
    'USER_001': { name: 'Sarah Chen', type: 'normal', baseline: 75 },
    'USER_002': { name: 'Maria Garcia', type: 'escalating', baseline: 72 },
    'USER_003': { name: 'Emma Wilson', type: 'cyclic', baseline: 70 },
    'USER_004': { name: 'Priya Sharma', type: 'cyclic', baseline: 75 }
};

app.get('/api/status', (req, res) => {
    res.json({ 
        status: 'Server running', 
        mongodb: db ? 'Connected' : 'Disconnected',
        time: new Date().toISOString() 
    });
});

async function saveSOSEvent(eventData) {
    if (!sosEventsCollection) return null;
    try {
        const result = await sosEventsCollection.insertOne({
            ...eventData,
            createdAt: new Date().toISOString()
        });
        console.log('✅ Saved to MongoDB:', result.insertedId);
        return result.insertedId;
    } catch (error) {
        console.error('❌ Save failed:', error.message);
        return null;
    }
}

async function sendTelegramMessage(botToken, chatId, message) {
    const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
    const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            chat_id: chatId,
            text: message,
            parse_mode: 'HTML'
        })
    });
    const data = await response.json();
    if (!data.ok) throw new Error(data.description);
    return data;
}

app.post('/api/send-family-sms', async (req, res) => {
    try {
        const { userId, heartRate, location, timestamp } = req.body;
        const user = USER_BEHAVIORS[userId];
        if (!user) return res.status(400).json({ error: 'Invalid user ID' });

        const mapsLink = `https://maps.google.com/?q=${location.lat},${location.lng}`;
        const message = `🚨 <b>EMERGENCY ALERT</b> 🚨\n\n<b>${user.name}</b> is in DISTRESS!\n❤️ Heart Rate: ${heartRate} BPM\n📍 <a href="${mapsLink}">View Location</a>\n⏰ ${timestamp}`;
        
        const result = await sendTelegramMessage(TELEGRAM_CONFIG.FAMILY.botToken, TELEGRAM_CONFIG.FAMILY.chatId, message);
        
        await saveSOSEvent({
            userId, userName: user.name, userType: user.type,
            heartRate, alertType: 'FAMILY', location, status: 'SENT',
            telegramMessageId: result.result.message_id, timestamp
        });
        
        res.json({ success: true, messageId: result.result.message_id });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.post('/api/send-police-sms', async (req, res) => {
    try {
        const { userId, heartRate, location, timestamp } = req.body;
        const user = USER_BEHAVIORS[userId];
        const mapsLink = `https://maps.google.com/?q=${location.lat},${location.lng}`;
        const message = `🆘 <b>POLICE ALERT</b> 🆘\n\n<b>${user.name}</b> - HR: ${heartRate} BPM\n📍 <a href="${mapsLink}">Location</a>\n⏰ ${timestamp}`;
        
        const result = await sendTelegramMessage(TELEGRAM_CONFIG.POLICE.botToken, TELEGRAM_CONFIG.POLICE.chatId, message);
        
        await saveSOSEvent({
            userId, userName: user.name, userType: user.type,
            heartRate, alertType: 'POLICE', location, status: 'SENT',
            telegramMessageId: result.result.message_id, timestamp
        });
        
        res.json({ success: true, messageId: result.result.message_id });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

app.post('/api/send-cancel-sms', async (req, res) => {
    try {
        const { userId, timestamp } = req.body;
        const user = USER_BEHAVIORS[userId];
        const message = `✅ <b>SOS CANCELLED</b>\n\n${user.name} cancelled the alert.`;
        await sendTelegramMessage(TELEGRAM_CONFIG.FAMILY.botToken, TELEGRAM_CONFIG.FAMILY.chatId, message);
        
        await saveSOSEvent({
            userId, userName: user.name, userType: user.type,
            alertType: 'CANCEL', status: 'CANCELLED', timestamp
        });
        
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

const PORT = process.env.PORT || 3000;
connectDB().then(() => {
    app.listen(PORT, () => {
        console.log('\n' + '='.repeat(60));
        console.log('🛡️  WOMEN SAFETY SOS - FULL SYSTEM');
        console.log('='.repeat(60));
        console.log('🌐 http://localhost:' + PORT);
        console.log('🗄️  MongoDB:', db ? 'Connected' : 'Disconnected');
        console.log('='.repeat(60) + '\n');
    });
});