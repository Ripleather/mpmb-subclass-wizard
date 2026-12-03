import { render } from 'preact';
import { App } from './App.js';
import { detectPlatform } from './platform.js';
import './styles.css';

detectPlatform().then((platform) =>
  render(<App loadScripts={platform.loadScripts} loadOfficial={platform.loadOfficial ?? undefined} download={platform.download} askClaude={platform.askClaude} inArtifact={platform.inArtifact} loadAttackData={platform.loadAttackData} />, document.getElementById('app')!),
);
