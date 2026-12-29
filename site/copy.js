// Adds a copy button to each code example that can be run as it is. The page works without it.
if (navigator.clipboard) {
  for (const pre of document.querySelectorAll('pre:not(.excerpt)')) {
    const box = document.createElement('div');
    box.className = 'code';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'bleeds';
    const word = new Text('Copy'); // The button also holds the picture of its blood, see buttons.js.
    button.append(word);
    const label = pre.getAttribute('aria-label') || document.getElementById(pre.getAttribute('aria-labelledby'))?.textContent;
    const say = document.createElement('span');
    say.className = 'sr';
    say.setAttribute('role', 'status');
    button.setAttribute('aria-label', `Copy: ${label}`);
    let timer;
    button.addEventListener('click', async () => {
      let text = 'Copied';
      try {
        await navigator.clipboard.writeText(pre.textContent);
      } catch {
        text = 'Not copied';
      }
      word.data = say.textContent = text;
      clearTimeout(timer);
      timer = setTimeout(() => {
        word.data = 'Copy';
        say.textContent = '';
      }, 2000);
    });
    pre.replaceWith(box);
    box.append(pre, button, say);
  }
}
