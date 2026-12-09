"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.setEndpointCurrentValue = setEndpointCurrentValue;
exports.getEndpointCurrentValue = getEndpointCurrentValue;
exports.getMacroZoneModeFonctionnementNode = getMacroZoneModeFonctionnementNode;
exports.getMicroZoneValueNode = getMicroZoneValueNode;
exports.getMulticapteurLuminosityEndpoint = getMulticapteurLuminosityEndpoint;
exports.getOrCreateMicroZoneModeAttributeModel = getOrCreateMicroZoneModeAttributeModel;
exports.getControlValueAttributeModel = getControlValueAttributeModel;
exports.setEndpointControlValue = setEndpointControlValue;
const spinal_env_viewer_plugin_documentation_service_1 = require("spinal-env-viewer-plugin-documentation-service");
async function setEndpointCurrentValue(endpoint, value) {
    const element = await endpoint.element.load();
    element.currentValue.set(value);
}
async function getEndpointCurrentValue(endpoint) {
    const element = await endpoint.element.load();
    return element.currentValue.get();
}
async function getMacroZoneModeFonctionnementNode(macroZone) {
    const firstLevelEndpoints = await macroZone.getChildren('hasBmsEndpoint');
    const firstEndpointLevel = firstLevelEndpoints.find(ep => ep.getName().get() === macroZone.getName().get());
    if (!firstEndpointLevel)
        return undefined;
    const secondLevelEndpoints = await firstEndpointLevel.getChildren('hasBmsEndpoint');
    return secondLevelEndpoints.find(ep => ep.getName().get() === 'Mode fonctionnement') || undefined;
}
async function getMicroZoneValueNode(microZone) {
    const firstLevelEndpoints = await microZone.getChildren('hasBmsEndpoint');
    const firstEndpointLevel = firstLevelEndpoints.find(ep => ep.getName().get() === microZone.getName().get());
    if (!firstEndpointLevel)
        return undefined;
    const secondLevelEndpoints = await firstEndpointLevel.getChildren('hasBmsEndpoint');
    return secondLevelEndpoints.find(ep => ep.getName().get() === 'Value') || undefined;
}
async function getMulticapteurLuminosityEndpoint(multicapteur) {
    const firstLevelEndpoints = await multicapteur.getChildren('hasBmsEndpoint');
    if (firstLevelEndpoints.length === 0)
        return undefined;
    const secondLevelEndpoints = await firstLevelEndpoints[0].getChildren('hasBmsEndpoint');
    return secondLevelEndpoints.find(ep => ep.getName().get() === 'Mesure_lux') || undefined;
}
async function getOrCreateMicroZoneModeAttributeModel(microZone) {
    const firstLevelEndpoints = await microZone.getChildren('hasBmsEndpoint');
    const microZoneEndpointNode = firstLevelEndpoints.find(ep => ep.getName().get() === microZone.getName().get());
    if (!microZoneEndpointNode)
        return undefined;
    const attribute = await spinal_env_viewer_plugin_documentation_service_1.attributeService.findOneAttributeInCategory(microZoneEndpointNode, 'default', 'mode');
    if (attribute != -1) {
        return attribute;
    }
    const newAttribute = await spinal_env_viewer_plugin_documentation_service_1.attributeService.addAttributeByCategoryName(microZoneEndpointNode, 'default', 'mode', 'auto');
    return newAttribute;
}
async function getControlValueAttributeModel(endpoint) {
    const attribute = await spinal_env_viewer_plugin_documentation_service_1.attributeService.findOneAttributeInCategory(endpoint, 'default', 'controlValue');
    if (attribute != -1) {
        return attribute;
    }
    const newAttribute = await spinal_env_viewer_plugin_documentation_service_1.attributeService.addAttributeByCategoryName(endpoint, 'default', 'controlValue', 'null');
    return newAttribute;
}
async function setEndpointControlValue(endpoint, value) {
    const attr = await getControlValueAttributeModel(endpoint);
    if (!attr)
        return false;
    attr.value.set(value);
    endpoint.info.directModificationDate.set(Date.now());
    return true;
}
//# sourceMappingURL=endpointHelpers.js.map