const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const mime = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.wasm': 'application/wasm',
    '.task': 'application/octet-stream',
    '.json': 'application/json',
    '.mp3': 'audio/mpeg',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
};

const server = http.createServer((request, response) => {
    function fail(status) {
        response.writeHead(status).end();
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') return fail(405);
    let relative;
    try {
        relative = decodeURIComponent(new URL(request.url, 'http://localhost').pathname).slice(1) || 'index.html';
    } catch {
        return fail(400);
    }
    const segments = relative.split('/');
    if (segments.some((part) => part.startsWith('.') || /[\\:\0]/.test(part))) return fail(404);
    const isPublic = relative === 'audio/default.mp3' || relative === 'index.html' || relative === 'ChristmasTree.html' ||
        ['css', 'js', 'vendor', 'images'].includes(segments[0]);
    const type = mime[path.extname(relative).toLowerCase()];
    if (!isPublic || !type) return fail(404);

    const filename = path.join(__dirname, ...segments);
    fs.stat(filename, (error, stat) => {
        if (error || !stat.isFile()) return fail(404);
        response.writeHead(200, {
            'Content-Type': type,
            'Content-Length': stat.size,
            'X-Content-Type-Options': 'nosniff',
        });
        if (request.method === 'HEAD') return response.end();
        const stream = fs.createReadStream(filename);
        stream.on('error', () => response.destroy());
        response.on('close', () => stream.destroy());
        stream.pipe(response);
    });
});

server.listen(0, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${server.address().port}/`;
    console.log(url);
    if (process.platform === 'win32' && !process.argv.includes('--no-open')) {
        execFile('rundll32.exe', ['url.dll,FileProtocolHandler', url], { windowsHide: true }, (error) => {
            if (error) console.log('Open the address above in Chrome or Edge.');
        });
    }
});
