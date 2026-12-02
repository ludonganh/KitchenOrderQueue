// Kitchen Order Queue - script.js
// Producer–Consumer / Bounded Buffer / FIFO
// - Counter chứa tối đa 3 đơn; đơn dư vào Waiting Queue.
// - "Kitchen Takes Next" lấy đơn cũ nhất ở Counter, xử lý 5 giây.
// - Khi bếp lấy đơn, đơn đầu Waiting Queue được chuyển lên Counter.
(function () {
  'use strict';

  var CAPACITY = 3;
  var COOK_SECONDS = 5;
  var TICK_MS = 100;

  var $ = function (id) { return document.getElementById(id); };
  var el = {};
  var state, ticker, lastSig = '0|0|0';

  function resetState() {
    if (ticker) clearInterval(ticker);
    ticker = null;
    state = { nextId: 1, counter: [], waiting: [], cooking: null, elapsed: 0, completed: [] };
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function timeText(d) { return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); }
  function oid(o) { return 'Order #' + o.id; }
  var PALETTE = ['#4d9cff', '#ff7eb6', '#36c58a', '#f3b64b', '#9b7bff', '#38d6e8', '#ff9f5a'];
  function colorOf(o) { return PALETTE[(o.id - 1) % PALETTE.length]; }

  // Thông báo nhỏ (toast)
  var toastStack;
  function toast(msg, tone) {
    if (!toastStack) {
      toastStack = node('div', 'toast-stack');
      document.body.appendChild(toastStack);
    }
    var t = node('div', 'toast ' + (tone || ''), msg);
    toastStack.appendChild(t);
    while (toastStack.children.length > 2) toastStack.removeChild(toastStack.firstChild);
    setTimeout(function () { t.classList.add('out'); }, 2600);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 3000);
  }

  function node(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function say(msg, tone) {
    el.message.textContent = msg;
    el.message.className = 'system-message' + (tone ? ' tone-' + tone : '');
    toast(msg, tone);
  }

  function bump(node_) {
    node_.classList.remove('bump');
    void node_.offsetWidth;
    node_.classList.add('bump');
  }

  // ---------- Render ----------
  function renderCounter() {
    el.slots.innerHTML = '';
    for (var i = 0; i < CAPACITY; i++) {
      var o = state.counter[i];
      var slot = node('div', o ? 'counter-order' : 'empty-slot');
      slot.appendChild(node('span', 'slot-number', pad(i + 1)));
      if (o) {
        slot.style.setProperty('--oc', colorOf(o));
        if (i === 0) slot.classList.add('is-next');
        slot.appendChild(node('span', 'order-id', oid(o)));
        slot.appendChild(node('span', 'order-detail', 'Created ' + timeText(o.createdAt)));
        slot.appendChild(node('span', 'slot-state', i === 0 ? 'Next to serve' : 'Waiting for kitchen'));
      } else {
        slot.appendChild(node('span', 'slot-state', 'Empty'));
      }
      el.slots.appendChild(slot);
    }
  }

  function renderOrderList(box, orders, emptyText, labelFn) {
    box.innerHTML = '';
    if (!orders.length) {
      box.className = 'order-list empty-state';
      box.textContent = emptyText;
      return;
    }
    box.className = 'order-list';
    orders.forEach(function (o, idx) {
      var card = node('div', 'order-card');
      card.style.setProperty('--oc', colorOf(o));
      var main = node('div', 'order-card-main');
      main.appendChild(node('strong', '', oid(o)));
      main.appendChild(node('small', '', labelFn(o)));
      card.appendChild(main);
      card.appendChild(node('span', 'order-position', '#' + (idx + 1)));
      box.appendChild(card);
    });
  }

  function renderKitchen() {
    var busy = !!state.cooking;
    el.kStatus.textContent = busy ? 'PROCESSING' : 'IDLE';
    el.kStatus.className = 'status-pill ' + (busy ? 'status-processing' : 'status-idle');

    el.kContent.innerHTML = '';
    el.kContent.classList.toggle('cooking', busy);
    el.kContent.appendChild(node('div', 'kitchen-visual', '♨'));
    var info = node('div');
    if (busy) {
      info.appendChild(node('p', 'kitchen-main-message', 'Processing ' + oid(state.cooking)));
      info.appendChild(node('p', 'muted-text', 'The kitchen is preparing this order.'));
    } else {
      info.appendChild(node('p', 'kitchen-main-message', 'Kitchen is ready.'));
      info.appendChild(node('p', 'muted-text', 'Take an order from the counter to start processing.'));
    }
    el.kContent.appendChild(info);

    var secs = Math.min(state.elapsed, COOK_SECONDS);
    el.timeLabel.textContent = (Math.round(secs * 10) / 10).toFixed(1).replace('.0', '') + ' / ' + COOK_SECONDS + ' sec';
    el.progress.style.width = (busy ? secs / COOK_SECONDS * 100 : 0) + '%';
    el.timeLabel.textContent = busy ? (COOK_SECONDS - secs).toFixed(1) + 's left · ' + el.timeLabel.textContent : el.timeLabel.textContent;
  }

  function render() {
    renderCounter();
    renderOrderList(el.waitingList, state.waiting, 'No waiting orders.', function (o) {
      return 'Created ' + timeText(o.createdAt);
    });
    renderOrderList(el.completedList, state.completed.slice().reverse(), 'No completed orders yet.', function (o) {
      return 'Completed ' + timeText(o.doneAt);
    });

    el.counterStat.innerHTML = state.counter.length + ' <small>/ ' + CAPACITY + '</small>';
    el.waitingStat.textContent = state.waiting.length;
    el.completedStat.textContent = state.completed.length;
    el.counterCap.textContent = state.counter.length + ' / ' + CAPACITY + ' occupied';
    el.waitingCount.textContent = state.waiting.length + ' waiting';

    var full = state.counter.length >= CAPACITY;
    el.counterCap.className = 'status-pill ' + (full ? 'status-full' : state.counter.length ? 'status-processing' : 'status-neutral');
    if (full) el.counterCap.textContent = 'FULL · 3 / 3';
    el.waitingCount.className = 'status-pill ' + (state.waiting.length ? 'status-waiting' : 'status-neutral');
    el.completedStat.parentNode.classList.toggle('has-done', state.completed.length > 0);

    var live = state.cooking ? ['is-busy', 'Kitchen processing ' + oid(state.cooking)]
             : full ? ['is-full', 'Counter full - kitchen idle']
             : ['', 'Simulation ready'];
    el.live.className = 'live-indicator ' + live[0];
    el.liveText.textContent = live[1];
    document.title = (state.cooking ? '♨ ' : '') + 'Kitchen Order Queue (' + state.counter.length + '/' + CAPACITY + ', ' + state.waiting.length + ' waiting)';

    var sig = state.counter.length + '|' + state.waiting.length + '|' + state.completed.length;
    if (sig !== lastSig) {
      var prev = lastSig.split('|');
      if (prev[0] != state.counter.length) bump(el.counterStat);
      if (prev[1] != state.waiting.length) bump(el.waitingStat);
      if (prev[2] != state.completed.length) bump(el.completedStat);
      lastSig = sig;
    }

    renderKitchen();
    el.takeBtn.disabled = !!state.cooking || state.counter.length === 0;
  }

  // ---------- Actions ----------
  function createOrder() {
    var order = { id: state.nextId++, createdAt: new Date() };
    if (state.counter.length < CAPACITY) {
      state.counter.push(order);
      say(oid(order) + ' was placed on the counter.', 'ok');
    } else {
      state.waiting.push(order);
      say('Counter is full (' + CAPACITY + '). ' + oid(order) + ' joined the waiting queue.', 'warn');
    }
    render();
  }

  function takeNext() {
    if (state.cooking) { say('Kitchen is busy with ' + oid(state.cooking) + '.', 'warn'); return; }
    if (!state.counter.length) { say('The counter is empty. Create an order first.', 'warn'); return; }

    var order = state.counter.shift(); // FIFO
    state.cooking = order;
    state.elapsed = 0;
    if (state.waiting.length) state.counter.push(state.waiting.shift());
    say('Kitchen took ' + oid(order) + '. Processing for ' + COOK_SECONDS + ' seconds.', 'busy');
    render();

    ticker = setInterval(function () {
      state.elapsed += TICK_MS / 1000;
      if (state.elapsed >= COOK_SECONDS) {
        clearInterval(ticker);
        ticker = null;
        order.doneAt = new Date();
        state.completed.push(order);
        state.cooking = null;
        state.elapsed = 0;
        say(oid(order) + ' is completed.', 'ok');
        render();
      } else {
        renderKitchen();
      }
    }, TICK_MS);
  }

  function restart() {
    resetState();
    say('System restarted. Create an order to begin.');
    el.progress.classList.remove('done');
    render();
  }

  function init() {
    el.createBtn = $('create-order-button');
    el.takeBtn = $('take-order-button');
    el.restartBtn = $('restart-button');
    el.message = $('system-message');
    el.counterStat = $('counter-stat');
    el.waitingStat = $('waiting-stat');
    el.completedStat = $('completed-stat');
    el.slots = $('counter-slots');
    el.counterCap = $('counter-capacity');
    el.waitingList = $('waiting-list');
    el.waitingCount = $('waiting-count');
    el.kStatus = $('kitchen-status');
    el.kContent = $('kitchen-content');
    el.timeLabel = $('processing-time-label');
    el.progress = $('processing-progress');
    el.completedList = $('completed-list');
    el.live = $('live-indicator');
    el.liveText = $('live-text');

    for (var k in el) {
      if (!el[k]) { console.error('Kitchen Order Queue: thiếu phần tử HTML cho "' + k + '"'); return; }
    }

    resetState();
    el.createBtn.addEventListener('click', createOrder);
    el.takeBtn.addEventListener('click', takeNext);
    el.restartBtn.addEventListener('click', restart);
    render();
    setupNav();
    document.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var k = e.key.toLowerCase();
      if (k === 'n') createOrder();
      else if (k === 't') takeNext();
      else if (k === 'r') restart();
    });
  }

  // Menu bên trái: tô sáng mục đang xem, bấm để cuộn mượt
  function setupNav() {
    var links = document.querySelectorAll('.sidebar-nav .nav-link');
    var targets = [];
    links.forEach(function (a) {
      var id = a.getAttribute('href').slice(1);
      var t = id === 'dashboard' ? document.querySelector('.topbar') : $(id);
      targets.push({ link: a, el: t });
      a.addEventListener('click', function (e) {
        e.preventDefault();
        if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setActive(a);
      });
    });
    function setActive(a) {
      links.forEach(function (l) { l.classList.toggle('active', l === a); });
    }
    function onScroll() {
      var best = targets[0];
      var line = window.innerHeight * 0.35;
      targets.forEach(function (t) {
        if (t.el && t.el.getBoundingClientRect().top <= line) best = t;
      });
      if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 4) best = targets[targets.length - 1];
      setActive(best.link);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
