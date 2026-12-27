export function exampleRail(kind, examples) {
  const base = new URL('../../', import.meta.url).pathname;
  return `<aside class="example-rail" aria-label="Showcase examples">
    <a class="rail-home" href="${base}index.html#examples" aria-label="All examples" title="All examples">
      <svg class="icon " aria-hidden="true" focusable="false" viewBox="0 0 24 24"><path d="M15 5 8 12l7 7"/></svg><span>Examples</span>
    </a>
    <a data-vault class="rail-home vault-link" href="${base}vault/index.html?view=${kind}">Vault</a>
    <nav class="rail-links" aria-label="Choose an example">${examples.map(({ slug, index, label }) => `
        <a href="${base}examples/${slug}/index.html" ${slug === kind ? 'aria-current="page"' : ''}>
          <span class="rail-index">${index}</span><span>${label}</span>
        </a>`).join('')}</nav>
  </aside>`;
}

// The same CSS rule reserves the graph's side column and decides when a panel can dock.
export function observeExampleLayout(root, onUndock) {
  const shell = root.querySelector('.observatory');
  const active = shell.querySelector('.rail-links [aria-current]');
  const canDock = () => parseFloat(getComputedStyle(shell).getPropertyValue('--inspector-space')) > 0;
  let docked = canDock();
  let width;
  const observer = new ResizeObserver(([entry]) => {
    const next = canDock();
    if (docked && !next) onUndock();
    docked = next;
    if (width !== entry.contentRect.width) {
      width = entry.contentRect.width;
      active?.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
  });
  observer.observe(shell);
  window.addEventListener('pagehide', () => observer.disconnect(), { once: true });
  return canDock;
}

export function createExampleShell(options) {
  const { root, config, kind, examples } = options;
  document.body.dataset.uiTheme = 'vector-relay';
  root.innerHTML = `
    <div class="observatory">
      ${exampleRail(kind, examples)}

      <header class="telemetry" aria-label="Renderer status">
        <output class="telemetry-chip" data-metric="backend">Starting</output>
        <output class="telemetry-chip" data-metric="fps">-- FPS</output>
        <output class="telemetry-chip telemetry-detail" data-metric="draws">-- draws</output>
        <span data-theme-mount></span>
      </header>

      <section class="graph-stage" aria-label="${config.title} graph">
        <canvas id="graph" tabindex="0" aria-label="Interactive three-dimensional force graph. Drag empty space to rotate, use the mouse wheel to zoom, and select a node to inspect it."></canvas>
        <output id="runtime-status" class="stage-status" data-state="loading" aria-live="polite">Starting renderer</output>
      </section>

      <aside id="inspector" class="node-inspector" data-open="false" inert aria-label="Selected node inspector">
        <header class="inspector-header"><div><p class="inspector-kicker">${config.flowControls ? 'Directional link flow' : config.cameraControls ? 'Camera tween' : 'Selected node'}</p><h1 data-inspector="label">${config.flowControls ? 'Source → target' : 'No selection'}</h1></div><button type="button" class="text-button" data-action="close-inspector">Close</button></header>
        ${options.inspectorContent}
        <dl class="inspector-facts">
          <div><dt>Surface</dt><dd data-inspector="surface">metallic</dd></div>
          <div><dt>GPU</dt><dd>shared</dd></div>
          <div><dt>Transform</dt><dd data-inspector="transform">pending</dd></div>
        </dl>
      </aside>

      <footer class="interaction-bar" aria-label="Graph controls">
        <span class="gesture-hint"><strong>Drag</strong> Rotate</span>
        <span class="gesture-hint"><strong>Wheel</strong> Zoom</span>
        <span class="gesture-hint"><strong>Shift drag</strong> Pan</span>
        <button type="button" data-action="inspector" aria-controls="inspector" aria-expanded="false">Inspector</button>
        <button type="button" data-action="reset"><kbd>R</kbd> Reset</button>
        <button type="button" data-action="focus"><kbd>F</kbd> Focus</button>
        ${config.actions.map((action) => `<button type="button" data-action="${action}">${options.actionLabel(action)}</button>`).join('')}
        <button type="button" data-action="effects" data-active="true" aria-pressed="true">Selection glow on</button>
        <label class="motion-control"><span>Reduced motion</span><input type="checkbox" data-control="reduced-motion" ${options.reducedMotion ? 'checked' : ''}></label>
      </footer>
    </div>`;
}
