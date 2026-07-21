const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const axios = require('axios');

const app = express();
const PORT = process.env.PORT || 3000;

// Firebase URL
const FIREBASE_URL = 'https://sonuc-islem-default-rtdb.europe-west1.firebasedatabase.app/examData.json';

// Middleware
app.use(cors({
    origin: ['https://sncislm.netlify.app', 'http://localhost:5500'],
    methods: ['GET', 'POST'],
    credentials: true
}));
app.use(bodyParser.json());

// Yardımcı fonksiyon: Veriyi Firebase'den çek
async function getDb() {
    try {
        const response = await axios.get(FIREBASE_URL);
        if (response.data) {
            return response.data;
        }
    } catch (error) {
        console.error("Firebase okuma hatası:", error.message);
    }
    return {
        announcementDate: "2026-07-22T13:00:00",
        results: []
    };
}

// Yardımcı fonksiyon: Veriyi Firebase'e kaydet
async function saveDb(data) {
    try {
        await axios.put(FIREBASE_URL, data);
        return true;
    } catch (error) {
        console.error("Firebase yazma hatası:", error.message);
        return false;
    }
}

// Admin Sayfası - Sonuç İşlemleri
app.get('/sonucislemleri', async (req, res) => {
    const db = await getDb();
    res.send(`
        <!DOCTYPE html>
        <html lang="tr">
        <head>
            <meta charset="UTF-8">
            <title>Admin - ADS Sonuç Yönetimi</title>
            <style>
                body { font-family: sans-serif; padding: 20px; background: #f4f4f4; }
                .container { max-width: 800px; margin: auto; background: white; padding: 20px; border-radius: 8px; box-shadow: 0 2px 10px rgba(0,0,0,0.1); }
                textarea { width: 100%; height: 200px; margin-bottom: 10px; font-family: monospace; }
                input { margin-bottom: 10px; padding: 8px; width: 100%; box-sizing: border-box; }
                button { background: #007bff; color: white; border: none; padding: 10px 20px; cursor: pointer; border-radius: 4px; }
                .hint { font-size: 0.8em; color: #666; margin-bottom: 10px; }
            </style>
        </head>
        <body>
            <div class="container">
                <h2>ADS Sınav Sonuç Yönetimi (Firebase)</h2>
                <label>Sonuç Açıklanma Tarihi (ISO format):</label>
                <input type="datetime-local" id="annDate" value="${db.announcementDate.slice(0, 16)}">
                
                <label>Sonuçlar JSON (Liste):</label>
                <div class="hint">Örn: [{"code":"A1B2C", "name":"Ahmet", "correct":40, "wrong":10, "total":50, "pointPerQ": 2}]</div>
                <textarea id="resultsJson">${JSON.stringify(db.results, null, 2)}</textarea>
                
                <button onclick="save()">Verileri Firebase'e Kaydet</button>
                <p id="msg"></p>
            </div>

            <script>
                async function save() {
                    document.getElementById('msg').innerText = "Kaydediliyor...";
                    try {
                        const data = {
                            announcementDate: document.getElementById('annDate').value,
                            results: JSON.parse(document.getElementById('resultsJson').value)
                        };
                        
                        const res = await fetch('/api/admin/setup', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(data)
                        });
                        
                        const result = await res.json();
                        document.getElementById('msg').innerText = result.message;
                    } catch(e) {
                        document.getElementById('msg').innerText = "Hata: " + e.message;
                    }
                }
            </script>
        </body>
        </html>
    `);
});

// Admin Kayıt API
app.post('/api/admin/setup', async (req, res) => {
    const { announcementDate, results } = req.body;
    
    // Sıralama (Rank) hesaplama
    const sortedResults = [...results].sort((a, b) => {
        const scoreA = a.score || (a.correct * (a.pointPerQ || 1));
        const scoreB = b.score || (b.correct * (b.pointPerQ || 1));
        return scoreB - scoreA;
    });

    const updatedData = {
        announcementDate: announcementDate,
        results: sortedResults.map((item, index) => ({
            ...item,
            rank: index + 1,
            net: item.net || (item.correct - (item.wrong / 4)),
            score: item.score || (item.correct * (item.pointPerQ || 1))
        }))
    };

    const success = await saveDb(updatedData);
    if (success) {
        res.json({ message: "Veriler başarıyla Firebase'e kaydedildi ve sıralandı!", data: updatedData });
    } else {
        res.status(500).json({ message: "Firebase'e kaydedilirken bir hata oluştu." });
    }
});

// Kullanıcı Sonuç API
app.get('/api/result/:code', async (req, res) => {
    const code = req.params.code.toUpperCase();
    const db = await getDb();
    
    const now = new Date();
    const annDate = new Date(db.announcementDate);

    if (now < annDate) {
        return res.status(403).json({ 
            error: "Sonuçlar henüz açıklanmadı.", 
            date: db.announcementDate 
        });
    }

    const person = db.results.find(r => r.code.toUpperCase() === code);
    
    if (!person) {
        return res.status(404).json({ error: "Girilen kod ile eşleşen sonuç bulunamadı." });
    }

    res.json({
        ...person,
        totalParticipants: db.results.length
    });
});

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
