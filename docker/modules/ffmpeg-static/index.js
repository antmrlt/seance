// Dans l'image Docker : le ffmpeg de Debian (x86-64 et ARM) à la place du binaire que npm téléchargerait.
module.exports = process.env.FFMPEG_PATH || '/usr/bin/ffmpeg'
