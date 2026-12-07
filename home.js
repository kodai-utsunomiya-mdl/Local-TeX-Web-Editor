// Keep bookmarks to the former single-page guide working.
const targets = {
  'features-title': '#features', 'requirements-title': 'guide/start/#requirements',
  'get-started': 'guide/start/#get-started', 'get-started-title': 'guide/start/#get-started', 'first-launch': 'guide/start/#first-launch',
  tex: 'guide/start/#tex-install', 'tex-title': 'guide/start/#tex-install', 'tex-install': 'guide/start/#tex-install', 'tex-existing': 'guide/start/#tex-existing',
  'tex-first-compile': 'guide/start/#tex-first-compile', 'tex-packages': 'guide/help/#tex-packages',
  projects: 'guide/projects/', 'projects-title': 'guide/projects/', 'project-open': 'guide/projects/#project-open',
  'project-zip': 'guide/projects/#project-zip', 'project-zip-export': 'guide/projects/#project-zip-export', 'browser-restore': 'guide/help/#browser-restore',
  editing: 'guide/writing/', 'editing-title':'guide/writing/', 'markdown-editing':'guide/writing/#markdown-editing', writing:'guide/writing/#writing',
  'writing-title':'guide/writing/#writing', updates:'guide/help/#application-updates', 'updates-title':'guide/help/#application-updates',
  'application-updates':'guide/help/#application-updates', 'settings-reset':'guide/help/#settings-reset',
};
function followOldBookmark() {
  const key = location.hash.slice(1);
  if (Object.hasOwn(targets, key)) location.replace(new URL(targets[key], document.querySelector('.brand').href));
}
followOldBookmark();
window.addEventListener('hashchange', followOldBookmark);
const select = document.getElementById('example-select');
function showExample(index) {
  select.selectedIndex = (index + select.length) % select.length;
  const option = select.selectedOptions[0];
  const image = document.getElementById('example-image');
  image.alt = option.textContent;
  image.src = option.value;
  document.getElementById('example-original').href = option.value;
  document.querySelector('.demo-panel .image-link').href = option.value;
  document.getElementById('example-caption').textContent = option.dataset.caption;
}
select.addEventListener('change', () => showExample(select.selectedIndex));
document.getElementById('example-previous').addEventListener('click', () => showExample(select.selectedIndex - 1));
document.getElementById('example-next').addEventListener('click', () => showExample(select.selectedIndex + 1));
document.querySelector('.demo-controls').hidden = false;


const downloads = document.getElementById('download');
const narrowScreen = matchMedia('(max-width: 720px)');
function showDownloadOptions() {
  downloads.open = !narrowScreen.matches || location.hash === '#download';
}
narrowScreen.addEventListener('change', showDownloadOptions);
window.addEventListener('hashchange', () => { if (location.hash === '#download') downloads.open = true; });
showDownloadOptions();
