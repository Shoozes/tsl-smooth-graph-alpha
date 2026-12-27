// Local line art uses a 48-unit grid. Each port and symbol inherits its circuit color.
const marks = {
  radar: '<circle r="19"/><circle r="11" opacity=".6"/><path d="M0-22v7M0 15v7M-22 0h7m30 0h7"/><g class="sweep"><path d="M0 0V-19A19 19 0 0 1 16-10Z" stroke="none" fill="currentColor" opacity=".35"/><path d="M0 0 16-10"/></g><circle r="3" fill="currentColor"/><circle cx="-9" cy="6" r="2" fill="currentColor"/>',
  cloud: '<circle cx="7" cy="-7" r="8"/><path d="M7-21v3M19-16l-3 3M22-6h-4M-4-16l2 2M-14 9a6 6 0 0 1-1-12 10 10 0 0 1 19 3A6 6 0 1 1 9 9Z" fill="#17171d"/><path d="m-11 14-2 4m11-4-2 4m11-4-2 4"/>',
  fuel: '<path d="M-17 17h24M-14 17v-33h17v33M3 0h4a4 4 0 0 1 4 4v4a3 3 0 0 0 6 0V-8l-6-6"/><path d="M-10-12h9v8h-9z" fill="currentColor"/>',
  ignite: '<path d="M1-20C2-8-12-8-7 3c-5-2-6-5-6-5C-20 9-10 19 0 19c14 0 21-16 9-26 0 0-1 5-3 6 2-8 1-14-5-19Z"/><path d="M0 2C-15 21 13 22 0 2Z" fill="currentColor"/>',
  standby: '<circle r="19"/><path d="M-5-7V7M5-7V7" stroke-width="4"/>',
  pad: '<path d="M-12-1-20 7v10l11-6M12-1l8 8v10L9 11" fill="#e56938"/><path d="M-10 11C-14-9-5-20 0-24 5-20 14-9 10 11Z" fill="#ffede0" stroke="#ffede0"/><path d="M-8-14 0-24 8-14Z" fill="currentColor"/><circle cy="-4" r="5" fill="#161623"/><path d="M-6 15 0 26 6 15Z" fill="currentColor"/><path d="M-14 19v6M14 19v6"/>',
  orbit: '<g transform="rotate(-26)"><circle r="16" fill="currentColor" fill-opacity=".35"/><path d="M-16 2Q0-5 16 2M-14-7Q0-12 14-7M-11 11Q0 8 11 11" stroke-width="1"/><path d="M-16-4C-45 1-10 12 17 5 32 1 26-3 16-4" stroke="#fcf8ff" stroke-width="2.4"/></g><circle cx="18" cy="-19" r="1.8" fill="currentColor"/>',
  clock: '<circle r="18"/><path d="M0-12V0l9 6M-8-22H8"/>',
  prism: '<path d="M-18 15 1-18 19 15Z" fill="currentColor" fill-opacity=".11"/><path d="M-26-2-6 0 8-2"/><path d="m7-2 18-5" stroke="#ff5268"/><path d="M7-1 25 1" stroke="#54f79e"/><path d="M7 0 25 9" stroke="#638fff"/>',
  mix: '<g fill-opacity=".28"><circle cy="-7" r="12" stroke="#ff5268" fill="#ff5268"/><circle cx="-8" cy="7" r="12" stroke="#54f79e" fill="#54f79e"/><circle cx="8" cy="7" r="12" stroke="#638fff" fill="#638fff"/></g>',
  screen: '<circle r="21" fill="currentColor" stroke="none"/><path d="M-12-6Q-9-13-3-13" stroke="#fff" stroke-opacity=".7" stroke-width="3"/>',
  mains: '<path d="M4-20-15 3H-2l-2 17L15-4H2Z" fill="currentColor" fill-opacity=".26"/>',
  battery: '<rect x="-20" y="-11" width="36" height="22" rx="3"/><path d="M20-5V5M-13-5V5M-5-5V5M3-5V5" stroke-width="4"/>',
  convert: '<path d="M-21 0Q-14-24-7 0T7 0T21 0M-19-17h38M-19 17h38"/>',
  train: '<rect x="-14" y="-19" width="28" height="31" rx="6"/><path d="M-14-2h28M-9 12l-5 7m23-7 5 7M-6 18H6M0-19v17"/><circle cx="-8" cy="5" r="1.4"/><circle cx="8" cy="5" r="1.4"/>',
  hospital: '<path d="M-6-18H6v12h12V6H6v12H-6V6h-12V-6h12Z" fill="currentColor" fill-opacity=".22"/>',
  home: '<path d="M-21-1 0-18 21-1M-16-5v22h11V5H5v12h11V-5"/>'
};

export function symbol(id, size, y = 0) {
  const art = marks[id] ?? '<circle r="14" fill="currentColor"/>';
  return `<g transform="translate(0 ${y}) scale(${size / 48})" fill="none" stroke="currentColor"
    stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${art}</g>`;
}
