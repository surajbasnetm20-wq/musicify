// Musicify 18.0 - Provider utilities and shared functions
// Audius, Jamendo, Internet Archive support

const defaultJamendo = '14f241fb';
function jamendoClient() { return read('jamendo87', '').trim() || defaultJamendo; }

const jsonCache = new Map();
async function json87(url) {
    if (jsonCache.has(url)) return jsonCache.get(url);
    const r = await fetch(url, { signal: AbortSignal.timeout ? AbortSignal.timeout(12000) : undefined });
    if (!r.ok) throw Error('HTTP ' + r.status);
    const j = await r.json();
    jsonCache.set(url, j);
    return j;
}

async function audiusSearch(q, page = 0, limit = 30) {
    const offset = page * limit;
    const r = await fetch('https://api.audius.co/v1/tracks/search?' + new URLSearchParams({ query: q, limit, offset, app_name: 'Musicify' }));
    if (!r.ok) throw Error('HTTP ' + r.status);
    const j = await r.json();
    return (j.data || []).filter(t => t.id && t.is_streamable !== false && !t.stream_conditions).map(t => ({
        id: 'audius-' + t.id,
        title: t.title,
        artist: t.user?.name,
        art: t.artwork?.['150x150'],
        url: 'https://api.audius.co/v1/tracks/' + encodeURIComponent(t.id) + '/stream?app_name=Musicify',
        kind: 'Audius',
        genre: t.genre,
        releaseDate: t.release_date,
        label: t.label,
        bpm: Number(t.bpm) || null,
        musicalKey: t.musical_key || null
    }));
}

async function jamendoSearch(q, page = 0, limit = 30) {
    const client = jamendoClient();
    if (!client) return [];
    const offset = page * limit;
    const params = new URLSearchParams({ client_id: client, format: 'json', search: q, limit, offset, audioformat: read('quality89', 'mp32'), include: 'musicinfo' });
    const r = await fetch('https://api.jamendo.com/v3.0/tracks/?' + params);
    if (!r.ok) throw Error('HTTP ' + r.status);
    const j = await r.json();
    if (j.headers?.status !== 'success') throw Error(j.headers?.error_message || 'Jamendo API error');
    return (j.results || []).filter(t => safeURL(t.audio)).map(t => ({
        id: 'jamendo-' + t.id,
        title: t.name,
        artist: t.artist_name,
        art: t.image,
        url: t.audio,
        kind: 'Jamendo',
        genre: (t.musicinfo?.tags?.genres || []).join(' '),
        releaseDate: t.releasedate,
        album: t.album_name,
        duration: t.duration,
        download: t.audiodownload_allowed === true ? safeURL(t.audiodownload) : ''
    }));
}

async function archive95(q, page) {
    const clean = q.replace(/[^\p{L}\p{N} ]/gu, ' ').trim();
    if (!clean) return [];
    const params = new URLSearchParams({ q: `mediatype:audio AND (title:(${clean}) OR creator:(${clean})) AND (licenseurl:creativecommons.org*)`, output: 'json', rows: '12', page: String(page + 1) });
    for (const f of ['identifier', 'title', 'creator', 'licenseurl']) params.append('fl[]', f);
    const j = await json87('https://archive.org/advancedsearch.php?' + params);
    const docs = (j.response?.docs || []).filter(d => /^https?:\/\/creativecommons\.org\/(?:licenses\/(?:by|by-sa)\/|publicdomain\/(?:zero|mark)\/)/i.test(String(d.licenseurl || '')));
    const results = await Promise.allSettled(docs.map(async d => {
        const id = encodeURIComponent(d.identifier);
        const m = await json87('https://archive.org/metadata/' + id);
        if (!/^https?:\/\/creativecommons\.org\/(?:licenses\/(?:by|by-sa)\/|publicdomain\/(?:zero|mark)\/)/i.test(String(m.metadata?.licenseurl || ''))) return [];
        return (m.files || []).filter(f => /\.mp3$/i.test(f.name) && f.private !== 'true' && f.source === 'original').slice(0, 3).map(f => ({
            id: 'archive-' + d.identifier + '-' + f.name,
            title: f.title || d.title || f.name,
            artist: String(f.creator || d.creator || 'Unknown artist'),
            art: 'https://archive.org/services/img/' + id,
            url: 'https://archive.org/download/' + id + '/' + f.name.split('/').map(encodeURIComponent).join('/'),
            kind: 'Internet Archive',
            license: String(m.metadata.licenseurl)
        }));
    }));
    return results.flatMap(r => r.status === 'fulfilled' ? r.value : []);
}

function unique87(items) { return [...new Map(items.map(t => [t.id, t])).values()]; }

async function providers87(q, page = 0) {
    const limit = 30;
    const tasks = [
        ['Audius', async () => audiusSearch(q, page, limit)]
    ];

    const jamendo = jamendoClient();
    if (jamendo) tasks.push(['Jamendo', async () => jamendoSearch(q, page, limit)]);

    const settled = await Promise.allSettled(tasks.map(t => t[1]()));
    return {
        items: settled.flatMap(r => r.status === 'fulfilled' ? r.value : []),
        errors: settled.flatMap((r, i) => r.status === 'rejected' ? [tasks[i][0]] : [])
    };
}

// --- Music filter ---
const nonMusic123 = /\b(podcast|audiobook|audio book|interview|fact[ -]?checking|news bulletin|news report|episode|sermon|lecture|spoken word|talk show|sound effects|field recording|documentary|press conference|speech|murli|language learning|guided prayer|food chains)\b/i;

function song123(t) {
    if (!t || !t.title) return false;
    if (nonMusic123.test([t.title, t.genre, t.artist].join(' '))) return false;
    if (t.blob) return true;
    return ['Audius', 'Jamendo', 'Internet Archive', 'Radio'].includes(t.kind) && !!safeURL(t.url);
}

// --- Search ranking and fuzzy matching ---
const norm105 = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

const consonants175 = Object.fromEntries([...'कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह'].map((c, i) => [c, 'k kh g gh ng ch chh j jh ny t th d dh n t th d dh n p ph b bh m y r l v sh sh s h'.split(' ')[i]]));
const vowels175 = {'अ':'a','आ':'aa','इ':'i','ई':'ii','उ':'u','ऊ':'uu','ए':'e','ऐ':'ai','ओ':'o','औ':'au','ऋ':'ri','ा':'aa','ि':'i','ी':'ii','ु':'u','ू':'uu','े':'e','ै':'ai','ो':'o','ौ':'au','ृ':'ri','ं':'n','ँ':'n','ः':'h'};

function roman175(s) {
    const a = [...norm105(s)];
    return a.map((c, i) => consonants175[c] !== undefined
        ? consonants175[c] + ((a[i+1] === '्' || vowels175[a[i+1]] || !a[i+1] || a[i+1] === ' ') ? '' : 'a')
        : c === '्' || c === '़' ? '' : vowels175[c] ?? c).join('');
}

const phon175 = s => roman175(s).replace(/aa/g, 'a').replace(/ii|ee/g, 'i').replace(/uu|oo/g, 'u').replace(/w/g, 'v').replace(/\s/g, '');

function distance175(a, b) {
    let r = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        let n = [i];
        for (let j = 1; j <= b.length; j++) n[j] = Math.min(n[j-1]+1, r[j]+1, r[j-1]+(a[i-1]!==b[j-1]));
        r = n;
    }
    return r[b.length];
}

function score175(t, q) {
    const a = norm105(t.title), b = norm105(t.artist || t.channel), n = norm105(q), p = phon175(q);
    if (!n) return 0;
    if (a === n) return 200;
    if (b === n) return 190;
    if (a + ' ' + b === n || b + ' ' + a === n) return 185;
    if (p && (phon175(a) === p || phon175(b) === p)) return 175;
    const words = n.split(' '), all = a + ' ' + b;
    if (all.includes(n)) return 120;
    if (words.every(w => all.includes(w))) return 100;
    const candidates = [a, b, ...all.split(' ')].map(phon175).filter(Boolean);
    const d = Math.min(...candidates.map(x => distance175(x, p)));
    return p.length >= 4 && d <= Math.min(2, Math.floor(p.length/4)) ? 70-d : 0;
}

function rank175(items, q) {
    const seen = new Set();
    return items.filter(t => t?.title && !nonMusic123.test([t.title, t.artist, t.channel, t.genre].join(' ')))
        .sort((a, b) => score175(b, q) - score175(a, q))
        .filter(t => {
            const artist = norm105(t.artist || t.channel);
            const k = artist ? norm105(t.title) + '|' + artist : String(t.id);
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
        });
}

// --- Taste/recommendation ---
function taste151Profile(history, library, likes, followed, now = Date.now()) {
    const artists = new Map(), genres = new Map(), seen = new Set();
    const add = (map, key, weight, label) => {
        key = String(key || '').trim().toLowerCase();
        if (!key) return;
        const old = map.get(key);
        map.set(key, { label: label || key, score: (old?.score || 0) + weight });
    };
    const byId = new Map(library.map(t => [t.id, t]));
    for (const h of history) {
        if (!h?.id) continue;
        seen.add(h.id);
        const age = Math.max(0, (now - Number(h.at || 0)) / 86400000);
        const w = Math.exp(-age / 30);
        add(artists, h.artist, w, h.artist);
        const t = byId.get(h.id);
        if (t?.genre) add(genres, t.genre, w, t.genre);
    }
    for (const id of likes) {
        const t = byId.get(id);
        if (t) { add(artists, t.artist, 4, t.artist); add(genres, t.genre, 3, t.genre); }
    }
    for (const a of followed) add(artists, a, 6, a);
    return { artists, genres, seen };
}

function taste151Rank(items, p, mode) {
    const key = s => String(s || '').trim().toLowerCase();
    return items.map((t, i) => ({
        t, i,
        score: Math.log1p(p.artists.get(key(t.artist))?.score || 0) * 3
             + Math.log1p(p.genres.get(key(t.genre))?.score || 0) * 2
             + (mode === 'fresh' ? (p.seen.has(t.id) ? -100 : 5) : 0)
    })).filter(x => mode !== 'fresh' || !p.seen.has(x.t.id))
      .sort((a, b) => b.score - a.score || a.i - b.i)
      .map(x => x.t);
}

function taste151Current() {
    return taste151Profile(history120, [...remote, ...tracks], fav, follows120);
}

// --- History (for taste) ---
let history120 = [], follows120 = [], exclusions120 = [];
history120 = read('history120', []);
follows120 = read('follows120', []);
exclusions120 = read('exclusions120', []);

audio.addEventListener('playing', () => {
    if (!current?.id) return;
    if (history120[0]?.id === current.id && Date.now() - history120[0].at < 60000) return;
    history120.unshift({ id: current.id, title: current.title, artist: current.artist, at: Date.now() });
    history120 = history120.slice(0, 500);
    try { save('history120', history120) } catch {}
});

function allowed120(t) {
    return !exclusions120.some(g => norm105(t.genre).includes(norm105(g)));
}

// --- YouTube Music discovery backend integration ---
const YT_BACKEND = 'https://musicify-risx.onrender.com';

async function ytmusicSearch(q) {
    try {
        const r = await fetch(YT_BACKEND + '/search?q=' + encodeURIComponent(q));
        if (!r.ok) return [];
        const j = await r.json();
        return j.items || [];
    } catch { return [] }
}

async function ytmusicAudioMatch(q) {
    // Try to find playable Audius tracks for the same title/artist
    const items = await ytmusicSearch(q);
    if (!items.length) return [];
    // Search Audius for each YouTube result title
    const results = await Promise.allSettled(
        items.slice(0, 5).map(t => audiusSearch(`${t.title} ${t.channel}`))
    );
    return results.flatMap(r => r.status === 'fulfilled' ? r.value : []);
}

// --- YouTube Music → Playable Audio Bridge ---
// Searches Audius for the same title/artist as a YouTube Music discovery result
async function ytmusicAudioMatch(q) {
    try {
        const items = await audiusSearch(q, 0, 10);
        return items.filter(t => safeURL(t.url));
    } catch { return [] }
}

// --- Lyrics (LRCLIB) ---
const norm90 = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const title90 = s => String(s || '').replace(/\s*[\[(](?:official (?:audio|video)|lyrics?|lyric video)[\])]\s*/gi, ' ').trim();

async function fetchLyrics(t) {
    if (!t) return null;
    const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : Number(t.duration) || 0;
    const params = new URLSearchParams({ track_name: title90(t.title), artist_name: t.artist || '' });
    if (duration) params.set('duration', Math.round(duration));
    const get = async path => {
        const r = await fetch('https://lrclib.net/api/' + path);
        if (r.status === 404) return null;
        if (!r.ok) throw Error('HTTP ' + r.status);
        return r.json();
    };
    try {
        let j = await get('get?' + params);
        if (!j) {
            const candidates = await get('search?' + new URLSearchParams({ track_name: title90(t.title), artist_name: t.artist || '' }));
            j = (Array.isArray(candidates) ? candidates : []).filter(x => norm90(x.trackName) === norm90(title90(t.title)) && norm90(x.artistName) === norm90(t.artist) && (!duration || Math.abs(x.duration - duration) <= 8)).sort((a, b) => Number(!!b.syncedLyrics) - Number(!!a.syncedLyrics))[0];
        }
        return j;
    } catch { return null }
}

