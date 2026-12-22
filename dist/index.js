"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const spinal_core_connectorjs_1 = require("spinal-core-connectorjs");
const spinal_env_viewer_graph_service_1 = require("spinal-env-viewer-graph-service");
const cron_1 = require("cron");
const events_1 = require("events");
events_1.EventEmitter.defaultMaxListeners = 100;
const logger_1 = require("./logger");
const regulation_1 = require("./regulation");
const endpointHelpers_1 = require("./endpointHelpers");
require('dotenv').config({ quiet: true });
class SpinalMain {
    hubConnection;
    hwCtxtMulticapteurs;
    hwCtxtZones;
    hwCtxtPositionsDeTravail;
    constructor() { }
    init() {
        logger_1.logger.regulation('Init connection to HUB...');
        const host = process.env.SPINALHUB_PORT
            ? `${process.env.SPINALHUB_IP}:${process.env.SPINALHUB_PORT}`
            : process.env.SPINALHUB_IP;
        const url = `${process.env.SPINALHUB_PROTOCOL}://${process.env.USER_ID}:${process.env.USER_PASSWORD}@${host}/`;
        logger_1.logger.regulation(`URL: ${url.replace(/\/\/.*@/, '//')}`);
        logger_1.logger.regulation(`Connecting to ${url.replace(/\/\/.*@/, '//')}`);
        const conn = spinal_core_connectorjs_1.spinalCore.connect(url);
        this.hubConnection = conn;
        return new Promise((resolve, reject) => {
            spinal_core_connectorjs_1.spinalCore.load(conn, process.env.DIGITALTWIN_PATH, async (graph) => {
                await spinal_env_viewer_graph_service_1.SpinalGraphService.setGraph(graph);
                logger_1.logger.regulation('HUB connection established.');
                resolve(graph);
            }, () => {
                logger_1.logger.warning('Connection failed! Please check your config file and the state of the hub.');
                reject();
            });
        });
    }
    async load(server_id) {
        if (!server_id) {
            return Promise.reject('Invalid serverId');
        }
        if (typeof spinal_core_connectorjs_1.FileSystem._objects[server_id] !== 'undefined') {
            return Promise.resolve(spinal_core_connectorjs_1.FileSystem._objects[server_id]);
        }
        try {
            return await this.hubConnection.load_ptr(server_id);
        }
        catch (error) {
            throw new Error(`Error loading model with server_id: ${server_id}`);
        }
    }
    async initJob() {
        const graph = spinal_env_viewer_graph_service_1.SpinalGraphService.getGraph();
        const contexts = await graph.getChildren('hasContext');
        this.hwCtxtMulticapteurs = contexts.find((ctx) => ctx.getName().get() === process.env.HARDWARE_CONTEXT_MULTICAPTEURS_NAME);
        this.hwCtxtZones = contexts.find((ctx) => ctx.getName().get() === process.env.HARDWARE_CONTEXT_ZONES_NAME);
        this.hwCtxtPositionsDeTravail = contexts.find((ctx) => ctx.getName().get() === process.env.HARDWARE_CONTEXT_POSITIONS_DE_TRAVAIL_NAME);
        if (!this.hwCtxtMulticapteurs) {
            logger_1.logger.warning(`Hardware context for multicapteurs not found. Expected name: ${process.env.HARDWARE_CONTEXT_MULTICAPTEURS_NAME}`);
        }
        if (!this.hwCtxtZones) {
            logger_1.logger.warning(`Hardware context for zones not found. Expected name: ${process.env.HARDWARE_CONTEXT_ZONES_NAME}`);
            return;
        }
        if (!this.hwCtxtPositionsDeTravail) {
            logger_1.logger.warning(`Hardware context for positions de travail not found. Expected name: ${process.env.HARDWARE_CONTEXT_POSITIONS_DE_TRAVAIL_NAME}`);
            return;
        }
        const hwCtxtZones_levels = await this.hwCtxtZones.getChildrenInContext(this.hwCtxtZones);
        const hwCtxtMulticapteurs_levels = await this.hwCtxtMulticapteurs.getChildrenInContext(this.hwCtxtMulticapteurs);
        const multicapteurInfoByMacroZoneName = new Map();
        await Promise.all(hwCtxtMulticapteurs_levels.map(async (level) => {
            const profileNodes = await level.getChildrenInContext(this.hwCtxtMulticapteurs);
            await Promise.all(profileNodes.map(async (profileNode) => {
                const profileName = profileNode.getName().get();
                let regulationProfileType;
                if (profileName === 'jour-1')
                    regulationProfileType = '1';
                else if (profileName === 'jour-2')
                    regulationProfileType = '2';
                else {
                    logger_1.logger.warning(`Unknown profile node "${profileName}" under level "${level.getName().get()}" in hwCtxtMulticapteurs (expected "jour-1" or "jour-2"). Skipping.`);
                    return;
                }
                const mcMacroZones = await profileNode.getChildrenInContext(this.hwCtxtMulticapteurs);
                await Promise.all(mcMacroZones.map(async (mcMacroZone) => {
                    const mcMacroZoneName = mcMacroZone.getName().get();
                    const multicapteurs = await mcMacroZone.getChildrenInContext(this.hwCtxtMulticapteurs);
                    const luminosityEndpoints = [];
                    await Promise.all(multicapteurs.map(async (multicapteur) => {
                        const lumEndpoint = await (0, endpointHelpers_1.getMulticapteurLuminosityEndpoint)(multicapteur);
                        if (!lumEndpoint) {
                            logger_1.logger.warning(`No "Mesure_lux" endpoint found for multicapteur ${multicapteur.getName().get()} (id: ${multicapteur._server_id}) under macroZone "${mcMacroZoneName}"`);
                            return;
                        }
                        luminosityEndpoints.push(lumEndpoint);
                    }));
                    if (multicapteurInfoByMacroZoneName.has(mcMacroZoneName)) {
                        logger_1.logger.warning(`Duplicate macroZone "${mcMacroZoneName}" in hwCtxtMulticapteurs — overwriting previous entry.`);
                    }
                    multicapteurInfoByMacroZoneName.set(mcMacroZoneName, {
                        regulationProfileType,
                        luminosityEndpoints,
                    });
                }));
            }));
        }));
        const gatewayArrays = await Promise.all(hwCtxtZones_levels.map(level => level.getChildrenInContext(this.hwCtxtZones)));
        const hwCtxtZones_gateways = gatewayArrays.flat();
        const macroZoneArrays = await Promise.all(hwCtxtZones_gateways.map(gateway => gateway.getChildrenInContext(this.hwCtxtZones)));
        const hwCtxtZones_macroZones = macroZoneArrays.flat();
        const macroZoneMap = new Map();
        await Promise.all(hwCtxtZones_macroZones.map(async (macroZone) => {
            const [microZones, modeFonctionnement] = await Promise.all([
                macroZone.getChildrenInContext(this.hwCtxtZones),
                (0, endpointHelpers_1.getMacroZoneModeFonctionnementNode)(macroZone),
            ]);
            if (!modeFonctionnement) {
                logger_1.logger.warning(`No "Mode fonctionnement" endpoint found for macroZone ${macroZone.getName().get()} (id: ${macroZone._server_id})`);
                return;
            }
            const macroZoneName = macroZone.getName().get();
            const mcInfo = multicapteurInfoByMacroZoneName.get(macroZoneName);
            if (!mcInfo) {
                logger_1.logger.warning(`MacroZone "${macroZoneName}" not found in hwCtxtMulticapteurs. Keeping with empty luminosityEndpoints and undefined regulationProfileType.`);
            }
            const modeControlValueAttribute = await (0, endpointHelpers_1.getControlValueAttributeModel)(modeFonctionnement);
            if (!modeControlValueAttribute) {
                logger_1.logger.warning(`No "controlValue" attribute on Mode fonctionnement endpoint for macroZone ${macroZoneName} (id: ${macroZone._server_id}); skipping.`);
                return;
            }
            const microZoneInfos = new Map();
            await Promise.all(microZones.map(async (microZone) => {
                const [valueEndpoint, modeAttribute] = await Promise.all([
                    (0, endpointHelpers_1.getMicroZoneValueNode)(microZone),
                    (0, endpointHelpers_1.getOrCreateMicroZoneModeAttributeModel)(microZone),
                ]);
                if (!valueEndpoint) {
                    logger_1.logger.warning(`No "Value" endpoint found for microZone ${microZone.getName().get()} (id: ${microZone._server_id}) under macroZone ${macroZone.getName().get()}`);
                    return;
                }
                if (!modeAttribute) {
                    logger_1.logger.warning(`No "mode" attribute available for microZone ${microZone.getName().get()} (id: ${microZone._server_id}) under macroZone ${macroZone.getName().get()}; skipping.`);
                    return;
                }
                const controlValueAttribute = await (0, endpointHelpers_1.getControlValueAttributeModel)(valueEndpoint);
                if (!controlValueAttribute) {
                    logger_1.logger.warning(`No "controlValue" attribute on Value endpoint for microZone ${microZone.getName().get()} (id: ${microZone._server_id}) under macroZone ${macroZone.getName().get()}; skipping.`);
                    return;
                }
                microZoneInfos.set(microZone, { valueEndpoint, modeAttribute, controlValueAttribute });
            }));
            macroZoneMap.set(macroZone, {
                modeFonctionnement,
                modeControlValueAttribute,
                regulationProfileType: mcInfo?.regulationProfileType,
                luminosityEndpoints: mcInfo?.luminosityEndpoints ?? [],
                microZones: microZoneInfos,
            });
        }));
        return macroZoneMap;
    }
}
const STEP_INTERVAL_MS = 10000;
async function Main() {
    const spinalMain = new SpinalMain();
    await spinalMain.init();
    const macroZoneMap = await spinalMain.initJob();
    if (!macroZoneMap) {
        logger_1.logger.warning('Failed to initialize job: macroZoneMap is undefined.');
        return;
    }
    (0, regulation_1.macroZoneMapLog)(macroZoneMap);
    for (const [macroZone, entry] of macroZoneMap) {
        if (!entry.regulationProfileType) {
            logger_1.logger.regulation(`Excluding macroZone "${macroZone.getName().get()}" (id ${macroZone._server_id}) from regulation/reset: no regulation profile type.`);
            macroZoneMap.delete(macroZone);
        }
    }
    logger_1.logger.regulation(`\n${macroZoneMap.size} macrozone(s) retained for regulation/reset after filtering.`);
    const resetCron = new cron_1.CronJob('0 12,19,22 * * *', async () => {
        logger_1.logger.regulation(`\n[CRON ${new Date().toLocaleTimeString()}] Resetting all Mode Fonctionnement to false...`);
        await (0, regulation_1.resetAllModes)(macroZoneMap);
    });
    resetCron.start();
    logger_1.logger.regulation('\nCron scheduled: Mode Fonctionnement reset at 12:00, 19:00, 22:00');
    logger_1.logger.regulation('\n========== Starting Luminosity Regulation ==========');
    await (0, regulation_1.startRegulationLoop)(macroZoneMap, STEP_INTERVAL_MS);
}
Main();
//# sourceMappingURL=index.js.map