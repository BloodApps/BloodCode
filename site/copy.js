// Adds a copy button to each code example that can be run as it is. The page works without it.
if (navigator.clipboard) {
  const words = document.documentElement.lang === 'de'
    ? { copy: 'Kopieren', copied: 'Kopiert', failed: 'Nicht kopiert' }
    : { copy: 'Copy', copied: 'Copied', failed: 'Not copied' };
  for (const pre of document.querySelectorAll('pre:not(.excerpt)')) {
    const box = document.createElement('div');
    box.className = 'code';
    const button = document.createElement('button');
    button.type = 'button';
    const word = new Text(words.copy);
    button.append(word);
    const label = pre.getAttribute('aria-label') || document.getElementById(pre.getAttribute('aria-labelledby'))?.textContent;
    const say = document.createElement('span');
    say.className = 'sr';
    say.setAttribute('role', 'status');
    button.setAttribute('aria-label', `${words.copy}: ${label}`);
    let timer;
    button.addEventListener('click', async () => {
      let text = words.copied;
      try {
        await navigator.clipboard.writeText(pre.textContent);
      } catch {
        text = words.failed;
      }
      word.data = say.textContent = text;
      clearTimeout(timer);
      timer = setTimeout(() => {
        word.data = words.copy;
        say.textContent = '';
      }, 2000);
    });
    pre.replaceWith(box);
    box.append(pre, button, say);
  }
}
