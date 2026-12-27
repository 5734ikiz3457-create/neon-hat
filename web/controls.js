// Tek girdi katmanı: klavye + fare + dokunmatik (joystick/butonlar) aynı struct'a.
const PREVENT = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const HOLD = ['hand', 'fire', 'run'];

export function createControls(act) {
  const keys = new Set();
  const out = { axisX: 0, axisY: 0, hand: false, fire: false, run: false };
  const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

  addEventListener('keydown', e => {
    if (PREVENT.includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Escape') act('pause');
    if (e.code === 'KeyM') act('mute');
    if (e.code === 'KeyE') act('enter');
    if (e.code === 'KeyR') act('reset');
  }, { passive: false });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  // fare ile ateş: sadece sahnenin üstüne tıklayınca (arayüz düğmeleri hariç)
  addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if (e.target.id === 'scene') { out.fire = true; e.preventDefault(); }
  });
  addEventListener('pointerup', e => { if (e.pointerType === 'mouse') out.fire = false; });

  /* ---------------- sağ tuşla etrafa bakma ----------------
     Fareyi basılı tutup hareket ettirdikçe biriken delta; oyun karesinde okunup sıfırlanır. */
  const look = { dx: 0, dy: 0, on: false };
  let lookId = -1, lx = 0, ly = 0;
  addEventListener('pointerdown', e => {
    if (e.target.id !== 'scene' || lookId !== -1) return;
    // fare: sağ tuş. dokunmatik: boş alana basılı parmak (sol alt joystick ve butonlar #scene'e değmez)
    if (e.pointerType === 'touch' ? e.button !== 0 : e.button !== 2) return;
    lookId = e.pointerId; look.on = true; lx = e.clientX; ly = e.clientY;
    e.preventDefault();
  });
  addEventListener('pointermove', e => {
    if (e.pointerId !== lookId) return;
    look.dx += e.clientX - lx; look.dy += e.clientY - ly;
    lx = e.clientX; ly = e.clientY;
    e.preventDefault();
  });
  const lookOff = e => { if (e.pointerId === lookId) { lookId = -1; look.on = false; } };
  addEventListener('pointerup', lookOff);
  addEventListener('pointercancel', lookOff);
  addEventListener('blur', () => { lookId = -1; look.on = false; });
  addEventListener('contextmenu', e => { if (e.target.id === 'scene') e.preventDefault(); });

  const held = (...c) => c.some(x => keys.has(x));

  /* ---------------- dokunmatik ---------------- */
  const btns = {};
  const stick = { id: -1 };
  let ox = 0, oy = 0;
  if (isTouch) {
    document.body.classList.add('touch');
    const layer = document.createElement('div');
    layer.id = 'touch';
    layer.innerHTML =
      '<div id="stickzone"></div><div id="stick"><i></i></div>' +
      '<div class="tbtns">' +
      '<button data-slot="drift" data-k="hand" class="big">DRIFT</button>' +
      '<button data-slot="fire" data-k="fire" class="fire hide">ATEŞ</button>' +
      '<button data-slot="enter" data-k="enter">BİN</button>' +
      '<button data-slot="reset" data-k="reset">YOL</button>' +
      '</div>';
    document.body.appendChild(layer);

    const zone = layer.querySelector('#stickzone');
    const pad = layer.querySelector('#stick'), knob = pad.querySelector('i');
    const R = 54;
    zone.addEventListener('pointerdown', e => {
      stick.id = e.pointerId; ox = e.clientX; oy = e.clientY;
      pad.style.left = ox - 62 + 'px';
      pad.style.top = oy - 62 + 'px';
      pad.classList.add('on');
      knob.style.transform = '';
      zone.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    zone.addEventListener('pointermove', e => {
      if (e.pointerId !== stick.id) return;
      const dx = e.clientX - ox, dy = e.clientY - oy;
      out.axisX = clamp(dx / R, -1, 1);
      out.axisY = clamp(-dy / R, -1, 1);
      const m = Math.hypot(dx, dy) || 1, s = m > R ? R / m : 1;
      knob.style.transform = `translate(${dx * s}px,${dy * s}px)`;
    });
    const off = e => {
      if (e.pointerId !== stick.id) return;
      stick.id = -1; out.axisX = out.axisY = 0;
      pad.classList.remove('on');
    };
    zone.addEventListener('pointerup', off);
    zone.addEventListener('pointercancel', off);

    layer.querySelectorAll('button').forEach(b => {
      btns[b.dataset.k] = b;
      const dn = e => {
        e.preventDefault();
        const k = b.dataset.k;
        if (HOLD.includes(k)) out[k] = true; else act(k);
        b.classList.add('on');
        try { b.setPointerCapture(e.pointerId); } catch { }
      };
      const up = () => {
        const k = b.dataset.k;
        if (HOLD.includes(k)) out[k] = false;
        b.classList.remove('on');
      };
      b.addEventListener('pointerdown', dn);
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('contextmenu', e => e.preventDefault());
    });
  }

  return {
    keys, out, look, isTouch, held,
    setMode(mode) {
      if (!isTouch) return;
      const foot = mode === 'foot';
      btns.hand.dataset.k = foot ? 'run' : 'hand';
      btns.hand.textContent = foot ? 'KOŞ' : 'DRIFT';
      btns.fire.classList.toggle('hide', !foot);
      btns.enter.textContent = foot ? 'BİN' : 'İN';
      out.hand = out.run = false;
    },
  };
}
