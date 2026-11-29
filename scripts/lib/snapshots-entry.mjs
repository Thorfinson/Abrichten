// The window's own code for the assembly pictures (utils/assemblySnapshots), bundled for a hidden Electron window by
// scripts/lib/pictures.mjs: the same scene, camera and colours as the window's print, drawn with WebGL.
import { renderAssemblySnapshots } from '../../src/renderer/src/utils/assemblySnapshots'
import { planAssembly } from '../../src/renderer/src/utils/assemblySteps'

globalThis.__abrichtenSnapshots = (project) => renderAssemblySnapshots(project, planAssembly(project))
