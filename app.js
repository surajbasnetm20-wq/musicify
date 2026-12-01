// Musicify 18.0 - Consolidated Architecture
const $ = id => document.getElementById(id);
const audio = $('audio');

// --- State ---
let db, tracks = [], queue = [], current = null, objectURL = null;
let tab = 'Home', shuffle = false, repeat = false, timer = null;
let fav = [], lists = {}, stats = {}, lyrics = {}, remote = [];

// --- Storage ---
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

// --- Utilities ---
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeURL = s => { try { let u = new URL(s); return u.protocol === 'https:' ? u.href : '' } catch { return '' } };
const status = s => $('status').textContent = s;
const fmt = n => Number.isFinite(n) ? Math.floor(n/60) + ':' + String(Math.floor(n%60)).padStart(2,'0') : 'LIVE';

// --- IndexedDB ---
const openDB = () => new Promise((res, rej) => {
    let r = indexedDB.open('pulse', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('songs', {keyPath: 'id'});
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
});
function store(mode, fn) {
    return new Promise((res, rej) => {
        let tx = db.transaction('songs', mode), r = fn(tx.objectStore('songs'));
        tx.oncomplete = () => res(r.result);
        tx.onerror = () => rej(tx.error);
    });
}
async function refresh() {
    tracks = [...await store('readonly', s => s.getAll()), ...remote];
    render();
}
function addRemote(t) {
    if (!remote.some(x => x.id === t.id)) {
        remote.push(t); save('remote', remote); tracks.push(t);
    }
}

// --- Rendering ---
function rows(items) {
    queue = items;
    return items.map((t, i) => `
        <div class="track">
            ${t.art && safeURL(t.art) ? `<img src="${esc(safeURL(t.art))}" alt="">` : '<span>♫</span>'}
            <div><b>${esc(t.title)}</b><br><small>${esc(t.artist || 'Local music')} · ${t.blob ? 'Offline' : esc(t.kind || 'Online')}</small></div>
            <button data-play="${i}" aria-label="Play">▶</button>
            <button data-fav="${i}" aria-label="Favourite">${fav.includes(t.id) ? '♥' : '♡'}</button>
            <button data-list="${i}" aria-label="Add to playlist">＋</button>
        </div>
    `).join('') || '<p>No tracks yet.</p>';
}

function render() {
    document.body.classList.toggle('drive', tab === 'Drive');
    const tabs = ['Home', 'Search', 'Library', 'Charts', 'More'];
    $('nav').innerHTML = tabs.map(t => `<button class="${tab === t ? 'active' : ''}" data-tab="${t}">${t}</button>`).join('');
    const p = $('panel');

    if (tab === 'Home') {
        const all = [...tracks].sort((a, b) => (stats[b.id] || 0) - (stats[a.id] || 0));
        p.innerHTML = `
            <div class="welcome"><span>YOUR DAILY SOUND</span><button data-tab="More">⚙</button></div>
            <h2>Jump back in</h2>
            <div class="u170rail">${rows(all.slice(0, 12))}</div>
            <div class="u170quick">
                <button data-tab="Search" style="background:#a13665">🔍 Search</button>
                <button data-tab="Library" style="background:#315a4c">♥ Liked</button>
                <button data-tab="Charts" style="background:#294e70">📊 Charts</button>
            </div>
        `;
    }
    else if (tab === 'Search') {
        p.innerHTML = `
            <section class="m84search">
                <input id="query" placeholder="Search artists, songs, genres…" autocomplete="off">
                <div class="suggest" id="suggest"></div>
                <div class="filters105" id="filters"></div>
                <h3>Results</h3>
                <div id="results" class="search-results"></div>
            </section>`;
        initSearch();
    }
    else if (tab === 'Library') {
        p.innerHTML = `
            <section>
                <h2>Your Library</h2>
                <label>Import audio <input id="files" type="file" accept="audio/*,.flac,.mp3,.m4a" multiple></label>
                <input id="filter" placeholder="Filter library">
                <div id="results" class="search-results">${rows(tracks)}</div>
            </section>`;
    }
    else if (tab === 'Charts') {
        p.innerHTML = `
            <section>
                <h2>Music Charts</h2>
                <p>Official chart references — rankings open at the source.</p>
                <div class="genres">
                    <button data-chart="NP">🇳🇵 Nepal</button>
                    <button data-chart="IN">🇮🇳 India</button>
                    <button data-chart="GB">🇬🇧 UK</button>
                    <button data-chart="US">🇺🇸 USA</button>
                    <button data-chart="ZZ">🌍 Global</button>
                </div>
                <h3 id="chartTitle">Audius Weekly Trending</h3>
                <div id="chartResults"></div>
            </section>`;
        loadCharts('ZZ');
    }
    else if (tab === 'More') {
        p.innerHTML = `
            <section>
                <h2>More</h2>
                <div class="moregrid">
                    <button data-tab="Home">🏠 Home</button>
                    <button data-tab="Search">🔍 Search</button>
                    <button data-tab="Library">📚 Library</button>
                    <button data-tab="Charts">📊 Charts</button>
                    <button data-tab="Smart">🤖 AI DJ & Radio</button>
                    <button data-tab="Jam">🎵 Jam & Connect</button>
                    <button data-tab="Drive">🚗 Driving Mode</button>
                    <button data-tab="Playlists">📝 Playlists</button>
                    <button data-tab="Settings">⚙ Settings</button>
                    <button data-concert>🎤 Live Events ↗</button>
                </div>
            </section>`;
    }
    else if (tab === 'Smart') {
        renderSmart();
    }
    else if (tab === 'Jam') {
        renderJam();
    }
    else if (tab === 'Drive') {
        p.innerHTML = `
            <section>
                <h2>Driving Playlist</h2>
                <p>Set up playback before driving.</p>
                ${rows(tracks.filter(t => lists.Driving?.includes(t.id)))}
            </section>`;
    }
    else if (tab === 'Playlists') {
        renderPlaylists();
    }
    else if (tab === 'Settings') {
        renderSettings();
    }
}

// --- Playback ---
async function play(t) {
    if (jamSession && !jamApplying) { return jamSelect(t); }
    if (!t) return;
    current = t;
    audio.pause();
    if (objectURL) URL.revokeObjectURL(objectURL);
    objectURL = t.blob ? URL.createObjectURL(t.blob) : null;
    audio.src = objectURL || t.url;
    $('now').textContent = t.title + ' · ' + (t.artist || '');

    if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') {
        try {
            navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist || 'Musicify' });
            for (const [k, v] of Object.entries({ play: () => jamSession ? (!jamState?.playing && jamToggle()) : audio.play(), pause: () => jamSession ? (jamState?.playing && jamToggle()) : audio.pause(), nexttrack: () => step(1), previoustrack: () => step(-1) })) {
                try { navigator.mediaSession.setActionHandler(k, v) } catch {}
            }
        } catch {}
    }

    try {
        await audio.play();
        stats[t.id] = (stats[t.id] || 0) + 1;
        save('stats', stats);
        status('');
    } catch (e) {
        status('Playback unavailable: ' + e.message);
    }
}

function step(d) {
    if (jamSession) return jamStep(d);
    const q = queue.length ? queue : tracks;
    if (!q.length) return;
    const i = q.findIndex(t => t.id === current?.id);
    play(q[shuffle ? Math.floor(Math.random() * q.length) : (i + d + q.length) % q.length]);
}

// --- Search ---
let searchSeq = 0, searchPage = 0, searchTerm = '', searchItems = [];
const searchCache = new Map();

function initSearch() {
    const input = $('query'), out = $('results'), suggest = $('suggest'), filters = $('filters');

    // Load suggestions
    function updateSuggest() {
        const value = input.value.trim();
        const recent = read('m84history', []).filter(x => typeof x === 'string');
        const known = [...tracks, ...remote].flatMap(t => [t.title, t.artist]).filter(Boolean);
        const defaults = ['Sajjan Raj Vaidya', 'Sujan Chapagain', 'Arijit Singh', 'Nepali acoustic', 'Hindi melodies', 'English pop'];
        const choices = [...new Set(value ? [...recent, ...known, ...defaults].filter(x => score175({title: x}, value) >= 65) : [...recent.slice(0, 5), ...defaults])].slice(0, 7);
        if (!choices.length) { suggest.innerHTML = ''; return; }
        const label = document.createElement('small');
        label.textContent = value ? 'Suggestions' : recent.length ? 'Recent searches & explore' : 'Explore suggestions';
        suggest.replaceChildren(label);
        for (const x of choices) {
            const b = document.createElement('button');
            b.textContent = x;
            b.onclick = () => { input.value = x; input.dispatchEvent(new Event('input')); clearTimeout(searchTimer); search(x); updateSuggest(); };
            suggest.append(b);
        }
    }

    let searchTimer;
    input.addEventListener('input', () => {
        searchSeq++;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => search(input.value.trim()), 250);
        updateSuggest();
    });

    input.addEventListener('keydown', e => {
        if (e.key === 'Enter') { clearTimeout(searchTimer); search(input.value.trim()); }
    });

    updateSuggest();

    // Filters
    filters.innerHTML = `
        <button data-filter-source="All" class="active">All sources</button>
        <button data-filter-source="Audius">Audius</button>
        <button data-filter-source="Jamendo">Jamendo</button>
        <button data-filter-source="Local">Local</button>
    `;
    filters.addEventListener('click', e => {
        const b = e.target.closest('[data-filter-source]');
        if (!b) return;
        filters.querySelectorAll('button').forEach(x => x.classList.remove('active'));
        b.classList.add('active');
        applyFilter(input.value.trim());
    });
}

async function search(q, more = false) {
    const out = $('results'), input = $('query');
    if (!out || tab !== 'Search') return;

    const token = ++searchSeq;
    const value = String(q || '').trim();
    if (!more) { searchPage = 0; searchTerm = value; searchItems = []; }
    if (!value) { out.innerHTML = ''; return; }

    out.textContent = 'Searching music…';
    const page = more ? searchPage + 1 : 0;

    const r = await providers87(value, page);

    if (token !== searchSeq || out !== $('results') || tab !== 'Search') return;

    const local = page ? [] : tracks.filter(t => `${t.title} ${t.artist || ''}`.toLowerCase().includes(value.toLowerCase()));
    const previous = searchItems.length;
    searchItems = unique87([...searchItems, ...local, ...r.items]);
    searchPage = page;

    const source = $('filters')?.querySelector('.active')?.dataset.filterSource || 'All';
    applyFilter(value, source);

    if (!more) {
        const h = read('m84history', []);
        save('m84history', [value, ...h.filter(x => x !== value)].slice(0, 12));
    }
    status(searchItems.length + ' audio results');
}

function applyFilter(value, source = 'All') {
    const out = $('results');
    const candidates = rank175([...searchItems], value).filter(t => source === 'All' || (source === 'Local' ? !!t.blob : t.kind === source));
    out.innerHTML = rows(candidates);
    if (searchItems.length && candidates.length > candidates.length - (out.querySelectorAll('.track').length)) {
        const moreBtn = document.createElement('button');
        moreBtn.id = 'more87';
        moreBtn.textContent = 'Load more songs';
        moreBtn.onclick = () => search(searchTerm, true);
        out.append(moreBtn);
    }
    if (searchItems.length > candidates.length) {
        const note = document.createElement('p');
        note.innerHTML = '<small>Unavailable: ' + esc('Filtered') + '</small>';
        out.append(note);
    }
}

// --- Chart loading ---
let chartMode = 'ZZ';
async function loadCharts(mode) {
    chartMode = mode;
    const out = $('chartResults'), title = $('chartTitle');
    if (!out) return;
    out.textContent = 'Loading…';
    try {
        let items = [];
        if (mode === 'ZZ') {
            const r = await fetch('https://api.audius.co/v1/tracks/trending?time=week&app_name=Musicify');
            if (!r.ok) throw Error('HTTP ' + r.status);
            const j = await r.json();
            items = (j.data || []).filter(t => t.id && t.is_streamable !== false && !t.stream_conditions).map(t => ({
                id: 'audius-' + t.id, title: t.title, artist: t.user?.name,
                art: t.artwork?.['150x150'] || t.artwork?.['480x480'],
                url: 'https://api.audius.co/v1/tracks/' + encodeURIComponent(t.id) + '/stream?app_name=Musicify',
                kind: 'Audius'
            }));
            title.textContent = 'Audius Weekly Trending';
        } else {
            const queries = { NP: 'Nepali', IN: 'Hindi', GB: 'English', US: 'English pop' };
            const r = await providers87(queries[mode] || 'music');
            items = r.items;
            title.textContent = mode === 'NP' ? 'Nepali Discovery' : mode === 'IN' ? 'Hindi Discovery' : mode === 'GB' ? 'UK Discovery' : 'US Discovery';
        }
        out.innerHTML = rows(items) || '<p>No tracks found.</p>';
    } catch (e) {
        out.textContent = 'Chart unavailable: ' + e.message;
    }
}

// --- Playlists ---
let selected112 = 'Favourites';
function renderPlaylists() {
    const p = $('panel');
    p.innerHTML = `
        <section>
            <input id="newlist" placeholder="New playlist">
            <button id="createlist">Create</button>
            <select id="listselect">${['Favourites', ...Object.keys(lists)].map(n => `<option ${n === selected112 ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
            <div id="results" class="search-results">${rows(tracks.filter(t => (selected112 === 'Favourites' ? fav : lists[selected112] || []).includes(t.id)))}</div>
        </section>`;

    document.getElementById('createlist')?.addEventListener('click', () => {
        const n = $('newlist').value.trim();
        if (n) { lists[n] = []; save('lists', lists); render(); }
    });

    $('listselect')?.addEventListener('change', e => {
        selected112 = e.target.value;
        $('results').innerHTML = rows(tracks.filter(t => (selected112 === 'Favourites' ? fav : lists[selected112] || []).includes(t.id)));
    });
}

// --- Smart (AI DJ & Radio) ---
function renderSmart() {
    const p = $('panel');
    p.innerHTML = `
        <section>
            <h2>🤖 AI DJ & Smart Radio</h2>
            <div class="chips">
                <button data-smart="dj">AI DJ</button>
                <button data-smart="radio">Smart Radio</button>
                <button data-smart="mixes">Personal Mixes</button>
                <button data-smart="taste">Taste Profile</button>
            </div>
            <div id="smartOut"></div>
        </section>`;
    initSmart();
}

function initSmart() {
    const out = $('smartOut');
    document.querySelectorAll('[data-smart]').forEach(b => b.addEventListener('click', e => {
        const mode = e.target.dataset.smart;
        document.querySelectorAll('[data-smart]').forEach(x => x.classList.remove('active'));
        e.target.classList.add('active');
        if (mode === 'dj') renderDJ(out);
        else if (mode === 'radio') renderRadio(out);
        else if (mode === 'mixes') renderMixes(out);
        else if (mode === 'taste') renderTaste(out);
    }));
    // Default to DJ
    renderDJ(out);
}

function renderDJ(out) {
    out.innerHTML = `
        <h3>AI DJ</h3>
        <input id="djPrompt" placeholder="e.g., Play relaxing Nepali songs for evening">
        <button id="djGo" class="primary">Generate</button>
        <div id="djResults"></div>`;
    $('djGo')?.addEventListener('click', async () => {
        const prompt = $('djPrompt').value.trim();
        if (!prompt) return;
        const results = await findDJ(prompt);
        $('djResults').innerHTML = rows(results) || '<p>No matching tracks.</p>';
    });
}

async function findDJ(prompt) {
    const terms = [];
    const p = prompt.toLowerCase();
    if (p.includes('nepali')) terms.push('Nepali');
    if (p.includes('hindi') || p.includes('bollywood')) terms.push('Hindi');
    if (p.includes('english') || p.includes('pop')) terms.push('English');
    if (p.includes('workout') || p.includes('gym') || p.includes('energetic')) terms.push('workout');
    if (p.includes('chill') || p.includes('relax') || p.includes('calm')) terms.push('chill');
    if (p.includes('acoustic')) terms.push('acoustic');
    if (p.includes('driving') || p.includes('road') || p.includes('commute')) terms.push('road trip');
    if (!terms.length) terms.push('indie pop');

    const r = await Promise.allSettled(terms.map(q => providers87(q)));
    const items = unique87(r.flatMap(x => x.status === 'fulfilled' ? x.value.items : [])).filter(song123);
    return taste151Rank(items, taste151Current(), 'mix').slice(0, 30);
}

function renderRadio(out) {
    out.innerHTML = `
        <h3>Smart Radio</h3>
        <input id="radioSeed" placeholder="Artist or mood" value="${current?.artist || ''}">
        <button id="radioGo" class="primary">Start Radio</button>
        <button id="freshGo">New to You</button>
        <div id="radioOut"></div>`;
    $('radioGo')?.addEventListener('click', () => startRadio($('radioSeed').value.trim()));
    $('freshGo')?.addEventListener('click', () => startFresh());
}

async function startRadio(term) {
    const out = $('radioOut');
    out.textContent = 'Finding music…';
    try {
        const r = await providers87(term || 'indie pop');
        const items = taste151Rank(unique87(r.items).filter(t => song123(t) && allowed120(t)), taste151Current(), 'mix').slice(0, 40);
        out.innerHTML = rows(items) || '<p>No playable tracks found.</p>';
    } catch (e) {
        out.textContent = 'Radio unavailable: ' + e.message;
    }
}

async function startFresh() {
    const out = $('radioOut');
    out.textContent = 'Finding new tracks…';
    const profile = taste151Current();
    const terms = [...profile.artists.values()].sort((a, b) => b.score - a.score).slice(0, 3).map(a => a.label);
    const r = await Promise.allSettled((terms.length ? terms : ['indie pop']).map(q => providers87(q)));
    const items = taste151Rank(unique87(r.flatMap(x => x.status === 'fulfilled' ? x.value.items : [])).filter(t => song123(t) && allowed120(t)), profile, 'fresh').slice(0, 30);
    out.innerHTML = rows(items) || '<p>No new tracks found.</p>';
}

function renderMixes(out) {
    out.innerHTML = `
        <h3>Personal Mixes</h3>
        <div class="chips">
            <button data-mix="Daily Mix">🎵 Daily Mix</button>
            <button data-mix="Discover Weekly">✦ Discover Weekly</button>
            <button data-mix="Release Radar">🆕 Release Radar</button>
            <button data-mix="Gym">💪 Gym</button>
            <button data-mix="Driving">🚗 Driving</button>
            <button data-mix="Night">🌙 Night</button>
        </div>
        <div id="mixOut"></div>`;
    document.querySelectorAll('[data-mix]').forEach(b => b.addEventListener('click', e => {
        const mix = e.target.dataset.mix;
        document.querySelectorAll('[data-mix]').forEach(x => x.classList.remove('active'));
        e.target.classList.add('active');
        runMix(mix, $('mixOut'));
    }));
}

async function runMix(name, out) {
    if (name === 'Taste profile') {
        const counts = {};
        for (const t of history120) counts[t.artist || 'Unknown'] = (counts[t.artist || 'Unknown'] || 0) + 1;
        out.innerHTML = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([a, n]) => `<p>${esc(a)} · ${n} plays</p>`).join('') || '<p>Listen to music to build your profile.</p>';
        return;
    }
    const artists = [...new Set([...follows120, ...history120.map(t => t.artist).filter(Boolean)])].slice(0, 3);
    const terms = {
        'Daily Mix': ['daily mix'],
        'Discover Weekly': ['indie pop', 'world music'],
        'Release Radar': artists.map(a => `artist:"${a.replace(/"/g, '')}" year:${new Date().getFullYear()}`),
        'Gym': ['workout music'],
        'Driving': ['road trip music'],
        'Night': ['relaxing music']
    }[name] || artists;
    if (!terms.length) return out.innerHTML = '<p>Follow artists or listen to songs first.</p>';
    out.textContent = 'Building mix…';
    const r = await Promise.allSettled(terms.map(q => providers87(q)));
    const items = unique87(r.flatMap(x => x.status === 'fulfilled' ? x.value.items : [])).filter(song123).slice(0, 30);
    out.innerHTML = rows(items) || '<p>No tracks found.</p>';
}

function renderTaste(out) {
    const profile = taste151Current();
    out.innerHTML = '<h3>Your Taste Profile</h3>';
    const top = [...profile.artists.values()].sort((a, b) => b.score - a.score).slice(0, 10);
    if (!top.length) { out.innerHTML += '<p>Listen to or like tracks to personalise your mix.</p>'; return; }
    for (const a of top) {
        const row = document.createElement('div');
        row.className = 'taste151artist';
        row.textContent = a.label;
        out.append(row);
    }
}

function renderSettings() {
    const p = $('panel');
    p.innerHTML = `
        <section>
            <h2>Settings · v18.1.0</h2>
            <h3>Playback</h3>
            <label>Sleep timer <input id="minutes" type="number" min="1" value="30"> minutes</label>
            <button id="sleep">Start timer</button>
            <button id="cancelSleep">Cancel timer</button>
            <label><input type="checkbox" id="autoQuality" ${localStorage.getItem('musicifyAutoQuality') === 'true' ? 'checked' : ''}> Reduce quality on slow networks</label>

            <h3>Lyrics / notes</h3>
            <textarea id="lyric" rows="6" style="width:100%">${esc(lyrics[current?.id] || '')}</textarea>
            <button id="saveLyric">Save</button>

            <h3>Music Sources</h3>
            <label>Jamendo client ID<input id="jamendoKey" value="${esc(read('jamendo87', '').trim() || '14f241fb')}" autocomplete="off"></label>
            <button id="saveJamendo">Save</button>
            <p><small>Get a key at <a href="https://developer.jamendo.com/" target="_blank" rel="noopener">developer.jamendo.com</a></small></p>

            <h3>Library</h3>
            <button id="remove">Remove current track from library</button>

            <h3>Appearance</h3>
            <label><input type="checkbox" id="motionReduce" ${read('motion142', false) ? 'checked' : ''}> Reduce motion</label>

            <h3>Data</h3>
            <button id="backup">Export library backup</button>
            <button id="refresh">Refresh app files (keeps library)</button>
        </section>`;

    document.getElementById('sleep')?.addEventListener('click', () => {
        clearTimeout(timer);
        timer = setTimeout(() => { audio.pause(); }, Math.max(1, +$('minutes').value || 30) * 60000);
        status('Sleep timer set; browser must remain active');
    });
    document.getElementById('cancelSleep')?.addEventListener('click', () => { clearTimeout(timer); status('Timer cancelled'); });
    document.getElementById('saveLyric')?.addEventListener('click', () => { if (current) { lyrics[current.id] = $('lyric').value; save('lyrics', lyrics); status('Saved'); } });
    document.getElementById('saveJamendo')?.addEventListener('click', () => { save('jamendo87', $('jamendoKey').value.trim()); status('Jamendo settings saved'); });
    document.getElementById('remove')?.addEventListener('click', async () => {
        if (current && confirm('Remove this track?')) {
            if (current.blob) await store('readwrite', s => s.delete(current.id));
            else { remote = remote.filter(t => t.id !== current.id); save('remote', remote); }
            audio.pause(); current = null; $('now').textContent = 'Nothing playing'; await refresh();
        }
    });
    document.getElementById('motionReduce')?.addEventListener('change', e => { save('motion142', e.target.checked); document.body.classList.toggle('reduce142', e.target.checked); });
    document.getElementById('backup')?.addEventListener('click', backupLibrary);
    document.getElementById('refresh')?.addEventListener('click', async () => {
        if (confirm('Refresh application files? Library and downloaded audio will stay on this device.')) {
            for (const k of await caches.keys()) if (k.startsWith('pulse-musicify-')) await caches.delete(k);
            await navigator.serviceWorker?.getRegistration().then(x => x?.update());
            location.reload();
        }
    });
    document.body.classList.toggle('reduce142', read('motion142', false));
}

async function backupLibrary() {
    const data = {
        version: '18.1.0',
        timestamp: Date.now(),
        tracks: tracks.filter(t => t.blob).map(t => ({ id: t.id, title: t.title, artist: t.artist, art: t.art, blob: true })),
        remote, fav, lists, stats, lyrics
    };
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'musicify-backup-' + Date.now() + '.json';
    a.click(); URL.revokeObjectURL(url);
    status('Backup exported');
}

// --- Event Handlers ---
document.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset, id = b.id;

    if (d.tab) { tab = d.tab; render(); return }
    if (d.play !== undefined) { const t = queue[+d.play]; if (!t.blob) addRemote(t); play(t); return }
    if (d.fav !== undefined) { const t = queue[+d.fav]; if (!t.blob) addRemote(t); fav = fav.includes(t.id) ? fav.filter(x => x !== t.id) : [...fav, t.id]; save('fav', fav); b.textContent = fav.includes(t.id) ? '♥' : '♡'; return }
    if (d.list !== undefined) { const t = queue[+d.list], n = prompt('Playlist name', 'Gym'); if (!n) return; if (!t.blob) addRemote(t); lists[n] = [...new Set([...(lists[n] || []), t.id])]; save('lists', lists); status('Added to ' + n); return }
    if (d.region89) { loadCharts(d.region89); return }
    if (d.chart) { loadCharts(d.chart); return }
    if (d.filterSource) { applyFilter($('query')?.value || '', d.filterSource); return }
    if (d.mix) { runMix(d.mix, $('mixOut')); return }
    if (d.smart) { initSmart(); return }
    if (d.concert) { window.open('https://www.songkick.com/', '_blank', 'noopener'); return }

    switch (id) {
        case 'play':
    if (jamSession) { jamToggle(); break; }
    if (current) {
        if (audio.paused) audio.play().catch(e => status(e.message));
        else audio.pause();
    } else {
        const q = $('query')?.value.trim();
        if (q) {
            status('Bridging to Audius…');
            ytmusicAudioMatch(q).then(r => r.length ? play(r[0]) : status('No playable audio found'));
        } else step(1);
    }
    break;
        case 'next': step(1); break;
        case 'prev': step(-1); break;
        case 'shuffle': shuffle = !shuffle; b.classList.toggle('active', shuffle); break;
        case 'repeat': if (jamSession) break; repeat = !repeat; audio.loop = repeat; b.classList.toggle('active', repeat); break;
        case 'more87': search(searchTerm, true); break;
        case 'djGo': findDJ($('djPrompt').value.trim()).then(r => $('djResults').innerHTML = rows(r) || '<p>No matching tracks.</p>'); break;
        case 'radioGo': startRadio($('radioSeed').value.trim()); break;
        case 'freshGo': startFresh(); break;
        case 'youtube142': window.open('https://music.youtube.com/search?q=' + encodeURIComponent($('query')?.value || ''), '_blank', 'noopener'); break;
    }
});

document.addEventListener('change', async e => {
    if (e.target.id === 'files') {
        try {
            for (let f of e.target.files) await store('readwrite', s => s.put({ id: crypto.randomUUID(), title: f.name.replace(/\.[^.]+$/, ''), blob: f }));
            await refresh(); status('Imported for offline listening');
        } catch (e) { status('Import failed: ' + e.message); }
    }
    if (e.target.id === 'listselect') $('results').innerHTML = rows(tracks.filter(t => (e.target.value === 'Favourites' ? fav : lists[e.target.value] || []).includes(t.id)));
    if (e.target.id === 'autoQuality') localStorage.setItem('musicifyAutoQuality', String(e.target.checked));
});

document.addEventListener('input', e => {
    if (e.target.id === 'filter') $('results').innerHTML = rows(tracks.filter(t => (t.title + ' ' + (t.artist || '')).toLowerCase().includes(e.target.value.toLowerCase())));
});

$('seek').oninput = () => {
    if (Number.isFinite(audio.duration)) { const pos = audio.duration * $('seek').value / 100; if (jamSession) jamCommand('seek', {position:pos}); else audio.currentTime = pos; }
};

audio.ontimeupdate = () => {
    $('seek').value = Number.isFinite(audio.duration) ? 100 * audio.currentTime / audio.duration : 0;
    $('clock').textContent = fmt(audio.currentTime) + ' / ' + fmt(audio.duration);
};

audio.onplay = () => { $('play').textContent = 'Ⅱ'; document.body.classList.add('playing') };
audio.onpause = () => { $('play').textContent = '▶'; document.body.classList.remove('playing') };
audio.onended = () => { if (!jamSession || jamSession.host) step(1); };
audio.onerror = () => status('Audio source unavailable or unsupported.');

// --- Initialization ---
fav=read("fav",[]); lists=read("lists",{}); stats=read("stats",{}); lyrics=read("lyrics",{}); remote=read("remote",[]);
openDB().then(x => { db = x; return refresh(); }).catch(e => status(e.message));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => status(e.message));

// Version badge
const badge = document.createElement('button');
badge.id = 'versionBadge';
badge.className = 'version142';
badge.textContent = 'v18.1.0';
document.querySelector('main h1').append(badge);