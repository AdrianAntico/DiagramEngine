# Public VSDX regression fixtures

Both files are unchanged copies from [dave-howard/vsdx at 6703e6c2](https://github.com/dave-howard/vsdx/tree/6703e6c2c906bea4051f43525ec9af9dcf735c13/tests), under the included BSD-3-Clause license.

| Local fixture | Upstream file | SHA-256 |
| --- | --- | --- |
| upstream-simple-connector.vsdx | test8_simple_connector.vsdx | 92e8ad6155c95a3e9f94e62215a3ba7c7b0739ac870deadb63cab5d6b2dd30bc |
| upstream-attached-connectors.vsdx | test4_connectors.vsdx | 6c0f92fe2ba10e2323609ee97391dd17f5e1fd3cefdcdfb726a5ef7d5ca6a566 |

Despite the upstream name, the first file contains two rectangles and no connectors. The second file's first two pages contain two declared dynamic connectors. Its third page uses unsupported stencils and exercises refusal.
