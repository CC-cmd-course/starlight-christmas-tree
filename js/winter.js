// Draw each evergreen vignette once at double resolution.
function evergreen(ctx, x, y, angle, length) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.strokeStyle = '#947650';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(length, 0);
    ctx.stroke();
    for (let i = 0; i < length; i += 1.6) {
        const size = Math.min(1, (length-i)/34);
        for (const side of [-1, 1]) {
            const dy = side * size * (7 + Math.random() * 19);
            const dx = size * (14 + Math.random() * 24);
            ctx.strokeStyle = ['#184438','#346857','#547c64','#285146','#72937a'][Math.floor(Math.random()*5)];
            ctx.lineWidth = 0.6 + Math.random() * 0.8;
            ctx.beginPath();
            ctx.moveTo(i, 0);
            ctx.quadraticCurveTo(i + dx/2, dy * 0.7, i + dx, dy);
            ctx.stroke();
        }
    }
    ctx.restore();
}

function ornament(ctx, x, y, radius, gold) {
    const gradient = ctx.createRadialGradient(x-radius*0.36, y-radius*0.44, 0, x, y, radius);
    const colors = gold ? ['#fff1c6','#d3a963','#735334','#b78f57'] :
        ['#fb9680','#bc403a','#611926','#96342d'];
    [0,0.24,0.87,1].forEach((offset,i) => gradient.addColorStop(offset, colors[i]));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI*2);
    ctx.fill();
    if (radius < 12) return;
    ctx.fillStyle = '#dfbf84';
    ctx.fillRect(x-5, y-radius-5, 10, 6);
    ctx.strokeStyle = '#ffebbf99';
    ctx.lineWidth = 0.9;
    for (const shift of [-3,3]) {
        ctx.beginPath();
        ctx.moveTo(x-radius, y+shift);
        ctx.quadraticCurveTo(x,y+shift+radius*0.55,x+radius,y+shift);
        ctx.stroke();
    }
}

export function initWinter() {
    for (const side of ['left','right']) {
        const canvas = document.createElement('canvas');
        canvas.className = 'evergreen ' + side;
        canvas.width = 640;
        canvas.height = 480;
        canvas.setAttribute('aria-hidden','true');
        const ctx = canvas.getContext('2d');
        ctx.scale(2,2);
        for (const [x,y,angle,length] of [
            [-12,228,-1.32,208],[-20,245,-0.23,272],[-10,236,-0.67,218],
            [18,133,-0.93,100],[32,210,-1.05,138],[82,179,-0.49,122],
            [114,214,-0.52,128],[156,201,0.07,143],[-10,211,-1.12,138],
        ]) evergreen(ctx,x,y,angle,length);
        ornament(ctx,69,186,27,side === 'right');
        ornament(ctx,121,216,17,side === 'left');
        for (const [x,y] of [[34,119],[130,174],[190,205]]) {
            ornament(ctx,x,y,5,false);
            ornament(ctx,x+9,y-4,5,false);
            ornament(ctx,x+7,y+6,4,false);
        }
        document.body.append(canvas);
    }
}
