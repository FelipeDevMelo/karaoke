/**
 * Baixa a versão nova em segundo plano e conta para a TV em que pé está.
 * Só instala quando alguém pede na TV ou quando o app fecha: nada interrompe a festa.
 */
function trackUpdates(updater, { notify, updated = false, pause = 2500 }) {
  let state;
  const set = (next) => notify((state = { ...next, updated }));
  set({ status: 'checking' });

  updater.autoInstallOnAppQuit = true;
  updater.on('checking-for-update', () => set({ status: 'checking' }));
  updater.on('update-not-available', () => set({ status: 'latest' }));
  updater.on('update-available', ({ version }) => set({ status: 'downloading', version, percent: 0 }));
  updater.on('download-progress', ({ percent }) => {
    const whole = Math.floor(percent);
    if (state.status === 'downloading' && whole !== state.percent) set({ ...state, percent: whole });
  });
  updater.on('update-downloaded', ({ version }) => set({ status: 'ready', version }));
  updater.on('error', (cause) => {
    console.error('Atualização:', cause.message);
    set({ status: 'failed' });
  });

  const check = () =>
    updater
      .checkForUpdates()
      .then((found) => (found ? found.downloadPromise : set({ status: 'failed' })))
      .catch(() => {}); // o evento 'error' já avisou
  void check();

  /** 'check' e 'install' são os botões da TV; sem ordem, só devolve o estado. */
  return (order) => {
    if (order === 'check' && ['latest', 'failed'].includes(state.status)) void check();
    if (order === 'install' && state.status === 'ready') {
      set({ status: 'installing', version: state.version });
      // Dá tempo de ler o aviso. Instala com a janelinha de progresso, para a TV não ficar sem nada, e reabre o app.
      setTimeout(() => updater.quitAndInstall(false, true), pause);
    }
    return state;
  };
}

module.exports = { trackUpdates };
