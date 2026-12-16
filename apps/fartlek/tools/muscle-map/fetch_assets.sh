#!/usr/bin/env bash
# Download the MakeHuman base mesh, default rig and the targets for a young male (all CC0) into assets/.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p assets
base=https://raw.githubusercontent.com/makehumancommunity/makehuman/master/makehuman/data
for f in 3dobjs/base.obj rigs/default.mhskel rigs/default_weights.mhw \
         targets/macrodetails/caucasian-male-young.target targets/macrodetails/african-male-young.target \
         targets/macrodetails/asian-male-young.target targets/macrodetails/universal-male-young-maxmuscle-averageweight.target; do
  curl -sSfL -o "assets/$(basename "$f")" "$base/$f"
done
echo "assets ready"
