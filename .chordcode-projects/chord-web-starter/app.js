const entries = [
  { title: 'Compiled desktop workspace bundle', time: '2m ago' },
  { title: 'Verified SQLite migration schema', time: '14m ago' },
  { title: 'Published API collection v1.2', time: '1h ago' },
];

const feed = document.getElementById('feed');
const buildsEl = document.getElementById('metric-builds');

function renderFeed() {
  if (!feed) return;
  feed.innerHTML = '';
  for (const entry of entries) {
    const li = document.createElement('li');
    const title = document.createElement('span');
    title.textContent = entry.title;
    const time = document.createElement('span');
    time.className = 'time';
    time.textContent = entry.time;
    li.append(title, time);
    feed.appendChild(li);
  }
}

document.getElementById('add-btn')?.addEventListener('click', () => {
  const num = entries.length + 1;
  entries.unshift({ title: `Release checkpoint #${num} staged`, time: 'just now' });
  if (buildsEl) buildsEl.textContent = String(num);
  renderFeed();
  console.log('Added release checkpoint #' + num);
});

document.getElementById('log-info')?.addEventListener('click', () => {
  console.info('Health check OK: workspace preview synced.');
});

document.getElementById('trigger-err')?.addEventListener('click', () => {
  console.error('TypeError: Cannot read properties of null at app.js:38:5');
});

renderFeed();
console.info('Chord Release Board booted successfully.');