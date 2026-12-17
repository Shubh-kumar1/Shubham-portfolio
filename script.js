const themeButton = document.querySelector('.theme-toggle');
const storedTheme = localStorage.getItem('portfolio-theme');
if (storedTheme === 'dark') document.body.classList.add('dark');

themeButton.addEventListener('click', () => {
  document.body.classList.toggle('dark');
  localStorage.setItem('portfolio-theme', document.body.classList.contains('dark') ? 'dark' : 'light');
});

const observer = new IntersectionObserver((entries) => {
  entries.forEach((entry) => {
    if (entry.isIntersecting) {
      entry.target.classList.add('visible');
      observer.unobserve(entry.target);
    }
  });
}, { threshold: 0.12 });

document.querySelectorAll('.reveal').forEach((element) => observer.observe(element));

const statElements = {
  leetcode: document.querySelector('#leetcode-solved'),
  github: document.querySelector('#github-commits'),
  status: document.querySelector('#live-status'),
};

const withPlus = (value) => `${new Intl.NumberFormat('en-IN').format(value)}<span>+</span>`;

function applyLiveStats(stats) {
  if (Number.isFinite(stats?.leetcode?.solved)) statElements.leetcode.innerHTML = withPlus(stats.leetcode.solved);
  if (Number.isFinite(stats?.github?.contributions)) statElements.github.innerHTML = withPlus(stats.github.contributions);
  if (stats?.updatedAt) {
    const updated = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(new Date(stats.updatedAt));
    statElements.status.innerHTML = `<i></i> Live coding stats Â· updated ${updated}`;
  }
}

async function loadLiveStats() {
  try {
    const response = await fetch('/api/live-stats', { cache: 'no-store' });
    if (!response.ok) throw new Error('Serverless stats unavailable');
    applyLiveStats(await response.json());
  } catch {
    statElements.status.innerHTML = '<i></i> Live stats unavailable â€” showing the last verified values';
  }
}

loadLiveStats();

// A portrait appears only after the owner publishes a new JPEG.
const portrait = new Image();
portrait.alt = '';
portrait.onload = () => {
  const frame = document.createElement('div');
  frame.className = 'profile-photo';
  frame.append(portrait);
  const hero = document.querySelector('.hero');
  hero.prepend(frame);
  hero.classList.add('has-photo');
};
fetch('/assets/portrait.json').then(response => response.json()).then(({jpeg}) => {
  if (jpeg) portrait.src = 'data:image/jpeg;base64,' + jpeg;
}).catch(() => {});
