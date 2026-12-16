/** @jest-environment node */
import { asElementId, asRevision, DEFAULT_SETTINGS, type Level } from "@permitzip/bim-kernel";
import { importIfc } from "@permitzip/bim-ifc";
import { PackSet, withPackSet } from "@permitzip/bim-pack";
import { buildBbsSchedule, RC_PACK } from "../src";

it("keeps an imported quarter circle above the 1575 mm cutting threshold", () => {
  withPackSet(PackSet.create([RC_PACK]), () => {
    const level: Level = { id: asElementId("lv"), kind: "level", version: 1, authoredRev: {}, name: "Level 1", elevationMm: 0 };
    const file = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION((''),'2;1');
FILE_NAME('quarter-turn.ifc','2026-12-16T00:00:00',('QC'),('QC'),'QC','QC','');
FILE_SCHEMA(('IFC4X3_ADD2'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.);
#2=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#3=IFCUNITASSIGNMENT((#2,#1));
#4=IFCCARTESIANPOINT((0.,0.,0.));
#5=IFCAXIS2PLACEMENT3D(#4,$,$);
#6=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-5,#5,$);
#7=IFCPROJECT('0000000000000000000001',$,'QC',$,$,$,$,(#6),#3);
#8=IFCLOCALPLACEMENT($,#5);
#9=IFCBUILDINGSTOREY('0000000000000000000004',$,'Level 1',$,$,#8,$,$,.ELEMENT.,0.);
#20=IFCCIRCLE(#5,1004.);
#21=IFCTRIMMEDCURVE(#20,(IFCPARAMETERVALUE(0.)),(IFCPARAMETERVALUE(1.5707963267948966)),.T.,.PARAMETER.);
#22=IFCSWEPTDISKSOLID(#21,8.,$,$,$);
#23=IFCSHAPEREPRESENTATION(#6,'Body','AdvancedSweptSolid',(#22));
#24=IFCPRODUCTDEFINITIONSHAPE($,$,(#23));
#25=IFCREINFORCINGBAR('0000000000000000000008',$,'B16',$,$,#8,#24,'B16','B500B',16.,$,$,.MAIN.,.TEXTURED.);
#26=IFCRELCONTAINEDINSPATIALSTRUCTURE('0000000000000000000009',$,$,$,(#25),#9);
ENDSEC;
END-ISO-10303-21;`;
    const result = importIfc(file, {
      model: { modelId: "rc-arc", revision: asRevision(0), elements: { [level.id]: level }, connections: [], settings: DEFAULT_SETTINGS },
      sourceId: "rc", label: "B16", referenceId: "r", sourceKey: "rc", disciplines: ["structure"],
    });
    const schedule = buildBbsSchedule(Object.fromEntries(result.records.map(r => [r.id, r])));
    expect(schedule.rows).toMatchObject([{
      exactMeanLengthMm: 1577.1, bs8666CutLengthMm: 1600, totalLengthM: 1.577, totalMassKg: 2.489,
    }]);
  });
});
