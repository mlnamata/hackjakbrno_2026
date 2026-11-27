# IRIS for Health Community (multi-arch: arm64 pro Raspberry Pi i amd64).
# Při buildu založí namespace FHIRSERVER a FHIR R4 endpoint /fhir/r4 (postup jako iris-fhir-template).
FROM intersystems/irishealth-community:2026.3
COPY --chown=irisowner:irisowner iris.script /tmp/iris.script
RUN iris start IRIS \
 && iris session IRIS < /tmp/iris.script \
 && iris stop IRIS quietly
