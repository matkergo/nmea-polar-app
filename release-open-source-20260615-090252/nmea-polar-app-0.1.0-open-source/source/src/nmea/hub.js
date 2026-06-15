const fs = require('fs');
const readline = require('readline');
const net = require('net');
const dgram = require('dgram');
const { SerialPort, ReadlineParser } = require('serialport');

class NmeaHub {
  constructor(onLine, onError) {
    this.onLine = onLine;
    this.onError = onError;
    this.resource = null;
    this.replayTimer = null;
  }

  static async listSerialPorts() {
    try {
      return await SerialPort.list();
    } catch (_err) {
      return [];
    }
  }

  async start(source) {
    if (!source || !source.type) throw new Error('Source NMEA invalide');
    if (source.type === 'serial') return this.startSerial(source);
    if (source.type === 'tcp') return this.startTcp(source);
    if (source.type === 'udp') return this.startUdp(source);
    if (source.type === 'replay') return this.startReplay(source);
    throw new Error(`Type de source non supporté: ${source.type}`);
  }

  startSerial(source) {
    if (!source.path) throw new Error('Port série manquant');
    const baudRate = Number(source.baudRate || 38400);
    const port = new SerialPort({ path: source.path, baudRate });
    const parser = port.pipe(new ReadlineParser({ delimiter: '\r\n' }));
    parser.on('data', this.onLine);
    port.on('error', err => this.onError(`Serial: ${err.message}`));
    this.resource = port;
  }

  startTcp(source) {
    if (!source.host || !source.port) throw new Error('Adresse TCP incomplète');
    const socket = net.createConnection({ host: source.host, port: Number(source.port) });
    socket.setEncoding('utf8');
    let buffer = '';
    socket.on('data', chunk => {
      buffer += chunk;
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || '';
      lines.forEach(this.onLine);
    });
    socket.on('error', err => this.onError(`TCP: ${err.message}`));
    this.resource = socket;
  }

  startUdp(source) {
    const port = Number(source.port || 10110);
    const socket = dgram.createSocket('udp4');
    socket.on('message', msg => {
      String(msg).split(/\r?\n/).filter(Boolean).forEach(this.onLine);
    });
    socket.on('error', err => this.onError(`UDP: ${err.message}`));
    socket.bind(port);
    this.resource = socket;
  }

  async startReplay(source) {
    if (!source.filePath) throw new Error('Fichier replay manquant');
    const content = fs.readFileSync(source.filePath, 'utf8');
    const lines = content.split(/\r?\n/).filter(Boolean);
    const intervalMs = Number(source.intervalMs || 250);
    let index = 0;
    this.replayTimer = setInterval(() => {
      if (index >= lines.length) index = 0;
      this.onLine(lines[index++]);
    }, intervalMs);
    this.resource = { close: () => clearInterval(this.replayTimer) };
  }

  async stop() {
    if (!this.resource) return;
    if (this.resource.close) this.resource.close();
    if (this.resource.destroy) this.resource.destroy();
    if (this.replayTimer) clearInterval(this.replayTimer);
    this.resource = null;
    this.replayTimer = null;
  }
}

module.exports = { NmeaHub };
