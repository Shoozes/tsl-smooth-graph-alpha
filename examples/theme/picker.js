import { themes, findTheme, hex } from './palettes.js';

const preference = 'forcegraph.theme';
const properties = ['bg', 'panel', 'raised', 'border', 'text', 'muted', 'accent',
  'onAccent', 'focus', 'backdrop', 'link', 'selected'];

function initialTheme() {
  const requested = findTheme(new URL(location.href).searchParams.get('theme'));
  if (requested) return requested;
  try { return findTheme(localStorage.getItem(preference)) ?? themes[0]; }
  catch { return themes[0]; }
}

function remember(theme) {
  // Store only a known palette id, including when a private vault is open.
  try { localStorage.setItem(preference, theme.id); } catch { /* Storage is optional. */ }
  const url = new URL(location.href);
  if (url.searchParams.get('theme') === theme.id) return;
  url.searchParams.set('theme', theme.id);
  try { history.replaceState(history.state, '', url); } catch { /* Local file viewer. */ }
}

function swatch(theme) {
  const strip = document.createElement('span');
  strip.className = 'theme-swatch';
  strip.setAttribute('aria-hidden', 'true');
  for (const color of [theme.nodes[0], theme.nodes[1], theme.selected]) {
    const dot = document.createElement('i');
    dot.style.background = hex(color);
    strip.append(dot);
  }
  return strip;
}

export function mountTheme(container, apply) {
  const root = document.documentElement;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'theme-trigger';
  button.dataset.themeButton = '';
  const name = document.createElement('span');
  const panel = document.createElement('div');
  panel.id = 'theme-options';
  const native = typeof panel.showPopover === 'function';
  if (native) panel.popover = 'auto';
  else panel.hidden = true;
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Theme');
  button.setAttribute('aria-controls', panel.id);
  button.setAttribute('aria-expanded', 'false');
  const heading = document.createElement('strong');
  heading.textContent = 'Theme';
  panel.append(heading);
  const choices = themes.map(theme => {
    const choice = document.createElement('button');
    choice.type = 'button';
    choice.dataset.themeOption = theme.id;
    choice.append(swatch(theme), theme.name);
    choice.onclick = () => {
      choose(theme.id);
      close();
      button.focus({ preventScroll: true });
    };
    panel.append(choice);
    return choice;
  });
  container.append(button);
  document.body.append(panel);
  let active;
  function choose(id, { persist = true } = {}) {
    const theme = findTheme(id);
    if (!theme) return;
    if (persist) remember(theme);
    if (theme === active) return;
    active = theme;
    root.dataset.palette = id;
    root.style.colorScheme = theme.light ? 'light' : 'dark';
    for (const key of properties) {
      const token = key.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
      root.style.setProperty('--theme-' + token, hex(theme[key]));
    }
    root.style.setProperty('--theme-method', hex(theme.nodes[0]));
    root.style.setProperty('--theme-property', hex(theme.nodes[1]));
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = hex(theme.panel);
    name.textContent = theme.name;
    button.replaceChildren(swatch(theme), name);
    button.title = 'Theme · ' + theme.name;
    button.setAttribute('aria-label', 'Theme: ' + theme.name);
    choices.forEach(choice => choice.setAttribute('aria-pressed', choice.dataset.themeOption === id));
    apply(theme);
  }
  function position() {
    const rect = button.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = panel;
    const top = rect.bottom + 7 + h <= innerHeight ? rect.bottom + 7 : rect.top - h - 7;
    panel.style.left = Math.max(8, Math.min(innerWidth - w - 8, rect.right - w)) + 'px';
    panel.style.top = Math.max(8, Math.min(innerHeight - h - 8, top)) + 'px';
  }
  function close() {
    if (native) panel.hidePopover();
    else { panel.hidden = true; toggle(false); }
  }
  function dismiss(event) {
    if (!panel.contains(event.target) && !button.contains(event.target)) close();
  }
  function toggle(open) {
    button.setAttribute('aria-expanded', open);
    if (open) {
      position();
      choices[themes.indexOf(active)].focus({ preventScroll: true });
      window.addEventListener('resize', position);
      window.addEventListener('scroll', position, true);
      if (!native) document.addEventListener('pointerdown', dismiss);
    } else {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      if (!native) document.removeEventListener('pointerdown', dismiss);
    }
  }
  if (native) {
    button.popoverTargetElement = panel;
    button.onclick = event => {
      // Place focus in the same turn as the click. The native toggle event
      // can arrive after the next keystroke on a busy rendering thread.
      event.preventDefault();
      if (panel.matches(':popover-open')) close();
      else {
        panel.showPopover({ source: button });
        toggle(true);
      }
    };
    panel.ontoggle = () => { if (!panel.matches(':popover-open')) toggle(false); };
  } else {
    button.onclick = () => {
      panel.hidden = !panel.hidden;
      toggle(!panel.hidden);
    };
  }
  panel.onkeydown = event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      button.focus({ preventScroll: true });
      return;
    }
    const i = choices.indexOf(document.activeElement);
    const index = { ArrowUp: i - 1, ArrowDown: i + 1, Home: 0, End: choices.length - 1 }[event.key];
    if (!Number.isInteger(index)) return;
    event.preventDefault();
    choices[(index + choices.length) % choices.length].focus();
  };
  choose(initialTheme().id, { persist: false });
  return choose;
}
