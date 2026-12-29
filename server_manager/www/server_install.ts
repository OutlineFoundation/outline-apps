// Copyright 2021 The Outline Authors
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

/** Represents the settings needed to launch a dockerized shadowbox. */
export interface ShadowboxSettings {
  imageId: string;
  metricsUrl: string;
  sentryApiUrl?: string;
  watchtowerRefreshSeconds?: number;
}

export function getShellExportCommands(
  settings: ShadowboxSettings,
  serverName: string,
  metricsEnabled: boolean
): string {
  const variables: {[name: string]: string | number} = {
    SB_IMAGE: settings.imageId,
    WATCHTOWER_REFRESH_SECONDS: settings.watchtowerRefreshSeconds,
    SENTRY_API_URL: settings.sentryApiUrl,
    SB_METRICS_URL: settings.metricsUrl,
    SB_METRICS_ENABLED: String(metricsEnabled),
  };
  const lines: string[] = [];
  for (const name in variables) {
    if (variables[name]) {
      lines.push(`export ${name}='${variables[name]}'`);
    }
  }
  lines.push(
    `export SB_DEFAULT_SERVER_NAME="$(printf '${bashEscape(serverName)}')"`
  );
  return lines.join('\n') + '\n';
}

function bashEscape(s: string): string {
  // Replace everything except ASCII letters, digits and spaces with the octal
  // escapes of its UTF-8 bytes. Quotes, backslashes and "%" are then safe in the
  // single-quoted printf format, and unlike "\u", octal escapes are part of POSIX
  // printf (the DigitalOcean script runs under /bin/sh). It also avoids an
  // apparent bug in DigitalOcean's handling of unicode characters in the
  // user_data value.
  return s.replace(/[^A-Za-z0-9 ]+/g, chars =>
    Array.from(
      new TextEncoder().encode(chars),
      byte => '\\' + byte.toString(8).padStart(3, '0')
    ).join('')
  );
}
