import fetch from "node-fetch";
import crypto from "crypto";

const baseServer = "https://allinonereborn.online/airteltv-web/live.php";

// ===========================
// HEADER ROTATION SYSTEM
// ===========================
const headerVariants = [
    {
        "User-Agent": "Mozilla/5.0 (Android 13; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0",
        "Sec-Fetch-Mode": "cors",
        "Sec-Fetch-Site": "same-origin"
    },
    {
        "User-Agent": "Mozilla/5.0 (Linux; Android 12; SM-A505F) AppleWebKit/537.36 Chrome/118.0 Mobile Safari/537.36",
        "Sec-Fetch-Mode": "navigate",
        "Sec-Fetch-Site": "same-origin"
    },
    {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36",
        "Sec-Fetch-Mode": "no-cors",
        "Sec-Fetch-Site": "same-origin"
    }
];

const commonHeaders = {
    "Host": "allinonereborn.online",
    "Accept": "*/*",
    "Accept-Language": "en-US,en;q=0.5",
    "Referer": "https://allinonereborn.online/airteltv-web/player.html",
    "Connection": "keep-alive"
};

// ===========================
// TOKEN
// ===========================
function generateToken() {
    return crypto.createHash("md5")
        .update(Date.now() + "-" + Math.random())
        .digest("hex");
}

// ===========================
// FETCH + RETRY
// ===========================
async function retryFetch(url, headers, retry = 3) {
    for (let i = 0; i < retry; i++) {
        try {
            let res = await fetch(url, { headers });
            let text = await res.text();

            if (res.status === 200 && text.length > 20) {
                return text;
            }
        } catch (err) {}

        await new Promise(r => setTimeout(r, 200));
    }
    return false;
}

// ===========================
// MAIN ROUTER
// ===========================
export default async function handler(req, res) {
    const rot = Math.floor(Math.random() * headerVariants.length);
    const headers = { ...commonHeaders, ...headerVariants[rot] };

    const path = req.url;

    // -----------------------------------------------------
    // INDEX ROUTE: /
    // -----------------------------------------------------
    if (path === "/" || path === "/index") {
        res.setHeader("Content-Type", "text/html");
        res.send(`
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Live Proxy Server</title>
<style>
body { font-family: Arial; background:#111; color:#fff; padding:40px; }
input { padding:10px; width:250px; font-size:16px; }
button { padding:10px 20px; font-size:16px; cursor:pointer; }
.container { max-width:600px; margin:auto; }
a { color:#00eaff; }
</style>
</head>
<body>
<div class="container">
    <h2>✔ Live Proxy Server (Node + Vercel)</h2>
    <p>Generate M3U8 Playlist URL:</p>

    <input id="chid" placeholder="Enter Channel ID">
    <button onclick="go()">Generate</button>

    <p style="margin-top:20px;">Result:</p>
    <div id="result"></div>
</div>

<script>
function go() {
    let id = document.getElementById('chid').value.trim();
    if (!id) return alert("Enter channel ID");

    let url = "/tracks-v1a1/" + id + "/mono.m3u8";

    document.getElementById('result').innerHTML = 
        "<a href='" + url + "' target='_blank'>" + url + "</a>";
}
</script>

</body>
</html>`);
        return;
    }

    // -----------------------------------------------------
    // PLAYLIST ROUTE
    // /tracks-v1a1/{id}/mono.m3u8
    // -----------------------------------------------------
    const playlistMatch = path.match(/^\/tracks-v1a1\/([^\/]+)\/mono\.m3u8/);

    if (playlistMatch) {
        const id = playlistMatch[1];
        const token = generateToken();

        const playlistURL =
            `${baseServer}?id=${encodeURIComponent(id)}&token=${token}`;

        const playlist = await retryFetch(playlistURL, headers);

        if (!playlist) {
            res.status(500).send("#ERROR: Playlist Fetch Failed");
            return;
        }

        let lines = playlist.replace(/\r/g, "").split("\n");
        let out = "#EXTM3U\n";

        for (let line of lines) {
            line = line.trim();
            if (!line) continue;

            if (line.startsWith("#")) {
                out += line + "\n";
                continue;
            }

            if (line.includes("?file=")) {
                const urlObj = new URL(line, baseServer);
                const enc = urlObj.searchParams.get("file");
                if (enc) out += `/track-v1a1/segment?seg=${encodeURIComponent(enc)}\n`;
                continue;
            }
        }

        res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
        res.send(out);
        return;
    }

    // -----------------------------------------------------
    // SEGMENT ROUTE
    // /track-v1a1/segment?seg=x
    // -----------------------------------------------------
    if (path.startsWith("/track-v1a1/segment")) {
        const seg = req.query.seg;
        if (!seg) {
            res.status(400).send("No segment provided");
            return;
        }

        const token = generateToken();
        const segURL =
            `${baseServer}?file=${encodeURIComponent(seg)}&token=${token}`;

        const segment = await retryFetch(segURL, headers);

        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Content-Type", "video/mp2t");

        if (!segment) {
            res.send(""); 
            return;
        }

        res.send(segment);
        return;
    }

    res.status(404).send("Invalid Route");
}
