// The window of the example program: the same four switches, the same bar and the same button as in checklist.blood.
const view = document.querySelector('.window');
const switches = [...view.querySelectorAll('input')];
const publish = view.querySelector('button');
const text = publish.querySelector('span');

function draw(published = false) {
  const done = switches.filter((s) => s.checked).length;
  view.querySelector('output').textContent = `${done} of ${switches.length}`;
  view.style.setProperty('--ready', done / switches.length);
  text.textContent = published ? 'Published' : 'Publish';
  publish.disabled = done < switches.length || published;
}
for (const s of switches) {
  s.disabled = false;
  s.addEventListener('change', () => draw());
}
publish.addEventListener('click', () => draw(true));
draw();
document.querySelector('.try').textContent = document.documentElement.lang === 'de'
  ? ' Leg den letzten Schalter um und probier es aus.'
  : ' Turn on the last switch to try it.';
