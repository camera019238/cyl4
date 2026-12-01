import {
  buildZipBlob,
  fetchBinary,
  resolveBuiltBundle,
  type ZipEntry,
} from './cloudflareExport';
import {
  GENERATE_EXE_BAT,
  RUN_DIRECT_BAT,
  WINDOWS_LAUNCHER_CS,
  WINDOWS_README_TXT,
} from './windowsLauncherTemplate';

export async function exportWindowsDesktopZip(): Promise<{
  ok: boolean;
  error?: string;
}> {
  const encoder = new TextEncoder();
  const bundle = await resolveBuiltBundle();
  if (!bundle) {
    return {
      ok: false,
      error:
        'Compila primero con "npm run build" para incluir los archivos de producción en el paquete Windows.',
    };
  }

  const entries: ZipEntry[] = [];

  const desktopHtml = `<!doctype html>
<html lang="es" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Cifras y Letras TV</title>
    <meta name="theme-color" content="#070D19" />
    <link rel="icon" type="image/x-icon" href="./icon.ico" />
    <link rel="icon" type="image/svg+xml" href="./icon.svg" />
    <link rel="manifest" href="./manifest.webmanifest" />
    <style>html,body,*,*::before,*::after{user-select:none!important;-webkit-user-select:none!important;}</style>
    <link rel="stylesheet" crossorigin href="./assets/app.css" />
    <script type="module" crossorigin src="./assets/app.js"></script>
  </head>
  <body class="bg-[#070D19] text-slate-100 antialiased select-none">
    <div id="root"></div>
  </body>
</html>
`;

  const manifestJson = JSON.stringify(
    {
      id: './',
      name: 'Cifras y Letras TV',
      short_name: 'CifrasLetras',
      description:
        'Concurso de Cifras y Letras con diccionario español, solucionador paso a paso, duelo CPU y modo offline.',
      start_url: './',
      scope: './',
      display: 'standalone',
      background_color: '#070D19',
      theme_color: '#070D19',
      lang: 'es',
      icons: [
        { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
        { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
      ],
    },
    null,
    2,
  );

  entries.push({ name: 'app/index.html', data: encoder.encode(desktopHtml) });
  entries.push({
    name: 'app/manifest.webmanifest',
    data: encoder.encode(manifestJson),
  });
  entries.push({ name: 'app/assets/app.js', data: bundle.jsBytes });
  entries.push({ name: 'app/assets/app.css', data: bundle.cssBytes });

  for (const chunk of bundle.chunks) {
    entries.push({ name: `app/assets/${chunk.name}`, data: chunk.data });
  }

  for (const [src, dest] of [
    [
      './assets/aistudio/cabecera.mp4',
      'app/assets/aistudio/cabecera.mp4',
    ],
    [
      './assets/aistudio/Lsound_c7ca658e.mp3',
      'app/assets/aistudio/Lsound_c7ca658e.mp3',
    ],
    [
      './assets/aistudio/Csound_66055636.mp3',
      'app/assets/aistudio/Csound_66055636.mp3',
    ],
    [
      './assets/aistudio/button-gong_26dfc93d.mp3',
      'app/assets/aistudio/button-gong_26dfc93d.mp3',
    ],
    [
      './assets/aistudio/infinite-loop_8ae8f147.mp3',
      'app/assets/aistudio/infinite-loop_8ae8f147.mp3',
    ],
    ['./icon.ico', 'app/icon.ico'],
    ['./icon.svg', 'app/icon.svg'],
    ['./apple-touch-icon.png', 'app/apple-touch-icon.png'],
    ['./pwa-192x192.png', 'app/pwa-192x192.png'],
    ['./pwa-512x512.png', 'app/pwa-512x512.png'],
    ['./pwa-maskable-512x512.png', 'app/pwa-maskable-512x512.png'],
  ]) {
    const data = await fetchBinary(src);
    if (data) entries.push({ name: dest, data });
  }

  entries.push({
    name: 'src/CifrasYLetrasLauncher.cs',
    data: encoder.encode(WINDOWS_LAUNCHER_CS),
  });
  entries.push({
    name: 'GENERAR_EJECUTABLE_WINDOWS.bat',
    data: encoder.encode(GENERATE_EXE_BAT.replace(/\n/g, '\r\n')),
  });
  entries.push({
    name: 'EJECUTAR_SIN_COMPILAR.bat',
    data: encoder.encode(RUN_DIRECT_BAT.replace(/\n/g, '\r\n')),
  });
  entries.push({
    name: 'LEEME_WINDOWS.txt',
    data: encoder.encode(WINDOWS_README_TXT.replace(/\n/g, '\r\n')),
  });

  const zipBlob = buildZipBlob(entries);
  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'CifrasYLetrasTV-Windows-EXE.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return { ok: true };
}
