// "What your PC can run": builds the choice from the tables below it, so every number is in the page only once.
// The page works without it. code.js reads data-rate and lets that many dots pass in a second.
{
  const form = document.querySelector('.picker');
  const result = document.querySelector('.result');
  const flow = document.querySelector('.flow');
  const flowNote = document.querySelector('.flow-note');
  const choices = form.querySelector('.choices');
  const select = form.querySelector('select');
  // The page says everything else itself; these are the words this script adds.
  const words = document.documentElement.lang === 'de' ? {
    other: 'Eine andere Karte ab 4 GB', measured: 'gemessen von LocalMaxxer', estimate: 'Schätzung von LocalMaxxer',
    smallEstimate: 'Schätzung nach den 8-GB-Karten, die LocalMaxxer getestet hat', download: 'zum Herunterladen',
    speed: 'Token pro Sekunde', none: 'Für diese Auswahl gibt es keine veröffentlichte Geschwindigkeit.',
  } : {
    other: 'Another card with 4 GB or more', measured: 'measured by LocalMaxxer', estimate: 'estimate by LocalMaxxer',
    smallEstimate: 'estimate, based on the 8 GB cards that LocalMaxxer tested', download: 'to download',
    speed: 'tokens per second', none: 'There is no published speed for this choice.',
  };
  const cells = (row) => [...row.cells].map((cell) => cell.textContent);

  const models = [...document.querySelectorAll('.by-memory tbody tr')].map((row) => {
    const [memory, model, download] = cells(row);
    return { memory, model, download };
  });
  models.forEach(({ memory }, i) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    const text = document.createElement('span');
    Object.assign(input, { type: 'radio', name: 'memory', value: i, defaultChecked: i === 2 });
    text.textContent = memory;
    label.append(input, text);
    choices.append(label);
  });

  const cards = [];
  for (const table of document.querySelectorAll('.by-card')) {
    const group = document.createElement('optgroup');
    group.label = table.dataset.group;
    for (const row of table.tBodies[0].rows) {
      const [name, speed, source] = cells(row);
      group.append(new Option(name, cards.length));
      cards.push({ name, rate: Number(speed), tested: ['Tested', 'Getestet'].includes(source), testedWith: row.dataset.memory });
    }
    if (table.dataset.group !== 'Mac') {
      group.append(new Option(words.other, cards.length));
      cards.push({ rate: 0 });
    }
    select.append(group);
  }

  const line = (className, text) => {
    const p = document.createElement('p');
    p.className = className;
    // Keep "4-bit" on one line.
    for (const part of text.split(/(\d-bit)/)) {
      const span = document.createElement('span');
      span.textContent = part;
      if (/^\d-bit$/.test(part)) span.className = 'nowrap';
      p.append(span);
    }
    return p;
  };

  function update() {
    const model = models[form.elements.memory.value];
    const card = cards[select.value];
    const small = model.model.startsWith('LFM');
    let rate = card.rate;
    const tested = card.tested && (!card.testedWith || card.testedWith === model.memory);
    let source = tested ? words.measured : words.estimate;
    if (small) {
      // The only published number is for a graphics card with 8 GB.
      rate = card.name?.endsWith(', 8 GB') ? 150 : 0;
      if (!tested) source = words.smallEstimate;
    }
    const left = document.createElement('div');
    left.append(line('model', model.model), line('', `${model.download} ${words.download}`));
    const right = document.createElement('div');
    if (rate) right.append(line('speed', `${rate} ${words.speed}`), line('', source));
    else right.append(line('', words.none));
    result.replaceChildren(left, right);
    flow.dataset.rate = rate;
    flowNote.hidden = !rate;
    dispatchEvent(new Event('ratechange'));
  }

  form.addEventListener('input', update);
  form.addEventListener('submit', (event) => event.preventDefault());
  // Browsers restore the choice when you come back to the page, without an input event.
  addEventListener('pageshow', update);
  form.hidden = result.hidden = false;
  update();
}
