// Copyright 2020 The Outline Authors
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//      http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

/**
 * Desktop VPN session lifecycle
 *
 * At startup, Electron main subscribes to Go's state changes and restores the
 * saved connection request, if present. A user connect starts or replaces the
 * native session and saves the request after a successful start. Go reports
 * changes to the window and tray. A Windows gateway change updates the upstream
 * dialer while packets continue through the same TAP and lwIP stack. Sleep
 * closes the forwarding devices and resume reopens them on the latest gateway.
 * Disconnect and explicit Quit close the session before clearing the saved
 * request. Closing the window hides it and leaves the session running.
 */

// Directly import @sentry/electron main process code.
// See: https://docs.sentry.io/platforms/javascript/guides/electron/#webpack-configuration
import * as os from 'os';
import * as path from 'path';
import * as process from 'process';
import * as url from 'url';

import * as Sentry from '@sentry/electron/main';
import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  MenuItemConstructorOptions,
  nativeImage,
  powerMonitor,
  shell,
  Tray,
} from 'electron';
import {autoUpdater} from 'electron-updater';

import {invokeGoMethod} from './go_plugin';
import {installRoutingServices} from './routing_service';
import {TunnelStore} from './tunnel_store';
import {closeVpn, establishVpn, onVpnStateChanged} from './vpn_service';
import {
  StartRequestJson,
  TunnelStatus,
} from '../web/app/outline_server_repository/vpn';
import * as errors from '../web/model/errors';

// TODO: can we define these macros in other .d.ts files with default values?
// Build-time macros injected by webpack's DefinePlugin:
//   - SENTRY_DSN is either undefined or a url string
//   - APP_VERSION should always be a string
declare const SENTRY_DSN: string | undefined;
declare const APP_VERSION: string;

// Run-time environment variables:
const debugMode = process.env.OUTLINE_DEBUG === 'true';

const IS_LINUX = os.platform() === 'linux';
const IS_WINDOWS = os.platform() === 'win32';

// When the app is started from a terminal (or with stdout/stderr piped) and
// the reader goes away (e.g. the terminal is closed), any further console
// output fails with EPIPE. Without a listener, Node turns that into an uncaught
// exception that crashes the main process. EPIPE only means nobody is reading
// our console output anymore, which is harmless (Sentry still records console
// breadcrumbs), so we ignore it. Any other stream error is rethrown.
//
// This is attached to the process streams rather than at individual call sites
// because they are the only common sink: console.* calls across
// client/electron/*.ts and electron-updater's default console logger write here.
function ignoreBrokenPipe(stream: NodeJS.WriteStream): void {
  stream.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EPIPE') {
      return;
    }
    throw err;
  });
}
ignoreBrokenPipe(process.stdout);
ignoreBrokenPipe(process.stderr);

if (IS_LINUX) {
  // GPU rendering freezes the UI on some Linux systems (buttons never paint on
  // the first-run screen): https://github.com/OutlineFoundation/outline-apps/issues/2794
  // Must be set before the app's "ready" event.
  app.commandLine.appendSwitch('disable-gpu');
}

// Used for the auto-connect feature. There will be a tunnel in store
// if the user was connected at shutdown.
const tunnelStore = new TunnelStore(app.getPath('userData'));

// Keep a global reference of the window object, if you don't, the window will
// be closed automatically when the JavaScript object is garbage collected.
let mainWindow: Electron.BrowserWindow | null;
let tray: Tray;

let isAppQuitting = false;
// Default to English strings in case we fail to retrieve them from the renderer process.
let localizedStrings: {[key: string]: string} = {
  'tray-open-window': 'Open',
  'connected-server-state': 'Connected',
  'disconnected-server-state': 'Disconnected',
  quit: 'Quit',
};

const TRAY_ICON_IMAGES = {
  connected: createTrayIconImage('connected.png'),
  disconnected: createTrayIconImage('disconnected.png'),
};

const enum Options {
  AUTOSTART = '--autostart',
}

/**
 * Sentry must be initialized before electron app is ready:
 *   - https://github.com/getsentry/sentry-electron/blob/3.0.7/src/main/ipc.ts#L70
 */
function setupSentry(): void {
  // Use 'typeof(v)' instead of '!!v' here to prevent ReferenceError
  if (typeof SENTRY_DSN !== 'undefined' && typeof APP_VERSION !== 'undefined') {
    // This config makes console (log/info/warn/error - no debug!) output go to breadcrumbs.
    Sentry.init({
      dsn: SENTRY_DSN,
      release: APP_VERSION,
      maxBreadcrumbs: 100,
      debug: debugMode,
    });
  }
}

function setupMenu(): void {
  if (debugMode) {
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        {
          label: 'Developer',
          submenu: Menu.buildFromTemplate([
            {role: 'reload'},
            {role: 'forceReload'},
            {role: 'toggleDevTools'},
          ]),
        },
      ])
    );
  } else {
    // Hide standard menu.
    Menu.setApplicationMenu(null);
  }
}

function setupTray(): void {
  tray = new Tray(TRAY_ICON_IMAGES.disconnected);
  // On Linux, the click event is never fired: https://github.com/electron/electron/issues/14941
  tray.on('click', () => {
    mainWindow?.show();
  });
  tray.setToolTip('Outline');
  updateTray(TunnelStatus.DISCONNECTED);
}

function setupWindow(): void {
  // Create the browser window.
  mainWindow = new BrowserWindow({
    width: 432,
    height: 768,
    resizable: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  // Icon is not shown in Ubuntu Dock. It is a recurrent issue happened in Linux:
  //   - https://github.com/electron-userland/electron-builder/issues/2269
  // A workaround is to forcibly set the icon of the main window.
  //
  // This is a workaround because the icon is fixed to 64x64, which might look blurry
  // on higher dpi (>= 200%) settings. Setting it to a higher resolution icon (e.g., 128x128)
  // does not work either because Ubuntu's image resize algorithm is pretty bad, the icon
  // looks too sharp in a regular dpi (100%) setting.
  //
  // The ideal solution would be: either electron-builder supports the app icon; or we add
  // dpi-aware features to this app.
  if (IS_LINUX) {
    mainWindow.setIcon(
      path.join(
        app.getAppPath(),
        'client',
        'electron',
        'icons',
        'png',
        '64x64.png'
      )
    );
  }

  const pathToIndexHtml = path.join(
    app.getAppPath(),
    'client',
    'www',
    'index_electron.html'
  );
  const webAppUrl = new url.URL(`file://${pathToIndexHtml}`);

  // Debug mode, etc.
  const queryParams = new url.URLSearchParams();
  if (debugMode) {
    queryParams.set('debug', 'true');
  }
  queryParams.set('appName', app.getName());
  webAppUrl.search = queryParams.toString();

  const webAppUrlAsString = webAppUrl.toString();

  console.info(`loading web app from ${webAppUrlAsString}`);
  mainWindow.loadURL(webAppUrlAsString);

  mainWindow.on('close', (event: Event) => {
    if (isAppQuitting) {
      // Actually close the window if we are quitting.
      return;
    }
    // Hide instead of close so we don't need to create a new one.
    event.preventDefault();
    mainWindow.hide();
  });

  mainWindow.on('closed', () => {
    // Clear the reference so callers can detect that the window is gone.
    mainWindow = null;
  });
  if (os.platform() === 'win32') {
    // On Windows we hide the app from the taskbar.
    mainWindow.on('minimize', (event: Event) => {
      event.preventDefault();
      mainWindow.hide();
    });
  }

  // TODO: is this the most appropriate event?
  mainWindow.webContents.on('did-finish-load', () => {
    // TODO: refactor channel name and namespace to a constant
    mainWindow.webContents.send(
      'outline-ipc-localization-request',
      Object.keys(localizedStrings)
    );
    interceptShadowsocksLink(process.argv);
  });

  // The client is a single page app - loading any other page means the
  // user clicked on one of the Privacy, Terms, etc., links. These should
  // open in the user's browser.
  mainWindow.webContents.on(
    'will-navigate',
    (event: Electron.Event, url: string) => {
      try {
        const parsed: URL = new URL(url);
        if (parsed.protocol === 'https:') {
          shell.openExternal(url);
        } else {
          console.warn(
            `Refusing to open URL with protocol "${parsed.protocol}"`
          );
        }
      } catch (e) {
        console.warn(`Could not parse URL ${url}:`, e);
      }
      event.preventDefault();
    }
  );
}

function updateTray(status: TunnelStatus) {
  const isConnected = status === TunnelStatus.CONNECTED;
  tray.setImage(
    isConnected ? TRAY_ICON_IMAGES.connected : TRAY_ICON_IMAGES.disconnected
  );
  // Retrieve localized strings, falling back to the pre-populated English default.
  const statusString = isConnected
    ? localizedStrings['connected-server-state']
    : localizedStrings['disconnected-server-state'];
  let menuTemplate = [
    {label: statusString, enabled: false},
    {type: 'separator'} as MenuItemConstructorOptions,
    {label: localizedStrings['quit'], click: quitApp},
  ];
  if (IS_LINUX) {
    // Because the click event is never fired on Linux, we need an explicit open option.
    menuTemplate = [
      {
        label: localizedStrings['tray-open-window'],
        click: () => mainWindow.show(),
      },
      ...menuTemplate,
    ];
  }
  tray.setContextMenu(Menu.buildFromTemplate(menuTemplate));
}

function createTrayIconImage(imageName: string) {
  const image = nativeImage.createFromPath(
    path.join(app.getAppPath(), 'client', 'resources', 'tray', imageName)
  );
  if (image.isEmpty()) {
    throw new Error(`cannot find ${imageName} tray icon image`);
  }
  return image;
}

// Explicit Quit waits for the queued disconnect and lets the window close.
async function quitApp() {
  isAppQuitting = true;
  await stopVpn();
  app.quit();
}

function interceptShadowsocksLink(argv: string[]) {
  if (argv.length > 1) {
    const protocols = ['ss://', 'ssconf://'];
    let url = argv[1];
    for (const protocol of protocols) {
      if (url.startsWith(protocol)) {
        if (mainWindow) {
          // The system adds a trailing slash to the intercepted URL (before the fragment).
          // Remove it before sending to the UI.
          url = `${protocol}${url
            .substring(protocol.length)
            .replace(/\/$/g, '')}`;
          // TODO: refactor channel name and namespace to a constant
          mainWindow.webContents.send('outline-ipc-add-server', url);
        } else {
          console.error('called with URL but mainWindow not open');
        }
      }
    }
  }
}

// Remember a successful manual connection for the next launch. On Windows,
// also start the app at login so it can restore the session.
async function setupAutoLaunch(request: StartRequestJson): Promise<void> {
  try {
    await tunnelStore.save(request);
    if (IS_WINDOWS) {
      app.setLoginItemSettings({openAtLogin: true, args: [Options.AUTOSTART]});
    }
    // TODO(linux): support auto-launch on Debian. First check whether the Go
    // backend service already restores the tunnel on reboot — if so, no
    // Electron-side auto-launch hook is needed.
  } catch (e) {
    console.error(`Failed to set up auto-launch: ${e.message}`);
  }
}

// Disable launch at login on Windows and forget the saved connection request.
async function tearDownAutoLaunch() {
  try {
    if (IS_WINDOWS) {
      app.setLoginItemSettings({openAtLogin: false});
    }
    await tunnelStore.clear();
  } catch (e) {
    console.error(`Failed to tear down auto-launch: ${e.message}`);
  }
}

// Chain start and stop requests to keep VPN calls and auto-launch updates in order.
let vpnChange = Promise.resolve();

/**
 * Runs a start, restore, or stop after the previous queued operation settles.
 * The caller receives its own operation's result. Only the queue catches the
 * rejection so the next request can still run after a failure.
 */
function changeVpn(operation: () => Promise<void>) {
  const result = vpnChange.then(operation);
  vpnChange = result.catch(() => {});
  return result;
}

// Queue the disconnect. Clear the restore settings only after Go closes the VPN.
async function stopVpn() {
  return changeVpn(async () => {
    await closeVpn();
    await tearDownAutoLaunch();
  });
}

// Send the tunnel ID and status to the renderer and update the tray icon.
function setUiTunnelStatus(status: TunnelStatus, tunnelId: string) {
  // TODO: refactor channel name and namespace to a constant
  const event = 'outline-ipc-proxy-status';
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(event, tunnelId, status);
  } else {
    console.warn(`received ${event} event but no mainWindow to notify`);
  }
  updateTray(status);
}

function checkForUpdates() {
  autoUpdater.checkForUpdates().catch(e => {
    console.error('Failed to check for updates', e);
  });
}

function main() {
  setupSentry();

  if (!app.requestSingleInstanceLock()) {
    console.log('another instance is running - exiting');
    app.quit();
  }

  app.setAsDefaultProtocolClient('ss');
  app.setAsDefaultProtocolClient('ssconf');

  // This method will be called when Electron has finished
  // initialization and is ready to create browser windows.
  // Some APIs can only be used after this event occurs.
  app.on('ready', async () => {
    // To clearly identify app restarts in Sentry.
    console.info('Outline is starting');

    setupMenu();
    setupTray();
    // TODO(fortuna): Start the app with the window hidden on auto-start?
    setupWindow();

    await onVpnStateChanged(setUiTunnelStatus);
    if (IS_WINDOWS) {
      // Chain promises to preserve event order across asynchronous native calls.
      let powerChange = Promise.resolve();
      const notify = (method: string) => {
        powerChange = powerChange
          .then(async () => {
            await invokeGoMethod(method, '');
          })
          .catch(err => console.error('VPN power event failed', err));
      };
      powerMonitor.on('suspend', () => notify('SuspendWindowsVPN'));
      powerMonitor.on('resume', () => notify('ResumeWindowsVPN'));
    }

    let requestAtShutdown: StartRequestJson | undefined;
    try {
      requestAtShutdown = await tunnelStore.load();
    } catch (e) {
      // Continue startup without a VPN if the restore request is missing or unreadable.
      console.warn('Could not load active tunnel: ', e);
      await tunnelStore.clear();
    }
    if (requestAtShutdown) {
      console.info(
        `was connected at shutdown, reconnecting to ${requestAtShutdown.id}`
      );
      setUiTunnelStatus(TunnelStatus.RECONNECTING, requestAtShutdown.id);
      try {
        const saved = requestAtShutdown;
        await changeVpn(() => establishVpn(saved, true));
        console.log(`reconnected to ${requestAtShutdown.id}`);
      } catch (e) {
        console.error(`could not reconnect: ${e.name} (${e.message})`);
      }
    }

    if (!debugMode) {
      checkForUpdates();
      // Check every six hours
      setInterval(checkForUpdates, 6 * 60 * 60 * 1000);
    }
  });

  app.on('second-instance', (event: Event, argv: string[]) => {
    interceptShadowsocksLink(argv);
    // Someone tried to run a second instance, we should focus our window.
    mainWindow?.show();
  });

  app.on('activate', () => {
    // On OS X it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    mainWindow?.show();
  });

  // This event fires whenever the app's window receives focus.
  app.on('browser-window-focus', () => {
    // TODO: refactor channel name and namespace to a constant
    mainWindow?.webContents.send('outline-ipc-push-clipboard');
  });

  // This IPC handler allows the renderer process to call functions exposed by the backend.
  // It takes two arguments:
  //   - method: The name of the method to call.
  //   - params: A string representing the input data to the function.
  //
  // The handler returns the output string from the Go function if successful.
  // Both the input string and output string need to be interpreted by the renderer process according
  // to the specific API being called.
  // If the function encounters an error, it throws an Error that can be parsed by the `PlatformError`.
  ipcMain.handle(
    'outline-ipc-invoke-method',
    async (_, method: string, params: string): Promise<string> => {
      // TODO(fortuna): move all other IPCs here.
      switch (method) {
        case 'StartProxying': {
          // Connect manually. If establishment fails, clean up the session and
          // its restore settings before releasing the queue to the next request.
          //
          // If any issues occur, an Error will be thrown, which you can try-catch around
          // `ipcRenderer.invoke`. But you should avoid depending on the specific error type.
          // Instead, you should use its message property (which would probably be a JSON representation
          // of a PlatformError). See https://github.com/electron/electron/issues/24427.
          //
          // TODO: refactor channel name and namespace to a constant
          const request = JSON.parse(params) as StartRequestJson;
          await changeVpn(async () => {
            try {
              await establishVpn(request, false);
            } catch (err) {
              await closeVpn();
              await tearDownAutoLaunch();
              throw err;
            }
            await setupAutoLaunch(request);
          });
          break;
        }

        case 'StopProxying':
          // Disconnects from the current server, if any.
          // TODO: refactor channel name and namespace to a constant
          await stopVpn();
          return '';

        case 'SuspendWindowsVPN':
        case 'ResumeWindowsVPN':
        case 'EstablishVPN':
        case 'CloseVPN':
        case 'SetVPNStateChangeListener':
          throw new Error('VPN lifecycle is managed by Electron main');
        default:
          return await invokeGoMethod(method, params);
      }
    }
  );

  // Install backend services and return the error code
  // TODO: refactor channel name and namespace to a constant
  ipcMain.handle('outline-ipc-install-outline-services', async () => {
    // catch custom errors (even simple as numbers) does not work for ipcRenderer:
    // https://github.com/electron/electron/issues/24427
    try {
      await installRoutingServices();
      return errors.ErrorCode.NO_ERROR;
    } catch (e) {
      if (typeof e === 'number') {
        return e;
      }
      return errors.ErrorCode.UNEXPECTED;
    }
  });

  // TODO: refactor channel name and namespace to a constant
  ipcMain.on('outline-ipc-quit-app', quitApp);

  // TODO: refactor channel name and namespace to a constant
  ipcMain.on(
    'outline-ipc-localization-response',
    (_, localizationResult: {[key: string]: string}) => {
      if (localizationResult) {
        localizedStrings = localizationResult;
      }
      updateTray(TunnelStatus.DISCONNECTED);
    }
  );

  // Notify the UI of updates.
  autoUpdater.on('update-downloaded', () => {
    // TODO: refactor channel name and namespace to a constant
    mainWindow?.webContents.send('outline-ipc-update-downloaded');
  });
}

main();
