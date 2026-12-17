# 脚本覆盖：脚本对各工具能做什么

## 退役策略

`@permitzip/bim-script` 是主要的 AI 能力层。日常使用的 MutinyBIM MCP 服务器最多保持 **10 个工具**：五个脚本工具（`bim_script_reference`、`bim_check_output`、`bim_run_script`、`bim_apply_output`、`bim_save_part_type`）、四个读取（`bim_model_summary`、`bim_query_elements`、`bim_inspect_network`、`bim_validation_issues`）以及 `bim_enable_pack`。

- **不再添加新的传统 MCP 工具。** 新的模型能力以 `@permitzip/bim-script` 函数和内核（kernel）/插件命令的形式发布，绝不会以新的单一用途 MCP 工具的形式发布。
- **所有非核心 MCP 服务器和传统的单一用途 MCP 插件包，都已被废弃，转向 `@permitzip/bim-script`。** 只有核心 MCP 服务器（`/mcp`，最多 10 个工具）获得持续支持。下方所有 **138** 个已被脚本覆盖的工具均已被废弃，并计划移除，改为 `@permitzip/bim-script`。调用这 138 个传统工具中的任何一个，都会追加一段通俗语言提示，指向 `bim_script_reference` 及其对应的脚本；该提示来自 `packages/bim-mcp/src/scripts/coverage.ts` 中的共享映射。
- **按设计保留为 MCP 工具的 21 个宿主步骤工具**（渲染、打印、出图、企业/工期构件库、Autodesk Docs，以及宿主存储的 lint/AI 读取）。它们不会被引导转向脚本。那些不会动态刷新工具列表的客户端（例如 Claude 远程连接器）在确实需要这 21 个宿主步骤工具中的某一个时，可以直接连接到 `/packs/<family>/mcp`。

其余 159 个工具仍留在服务器上，默认关闭，按家庭组织，由智能体开启（`--packs`、`/packs/<family>/mcp`，或 `bim_enable_pack`）。本页说明对其中每一个，脚本以什么代替。

脚本如何触达模型：`ctx.edit(command)` 可以接受内核或插件的任意命令（目前为 198 个；`bim_script_reference({ command })` 会展示某一命令的字段），工具包（kit）的辅助函数以带类型的单位构建常用命令，`ctx.model` 按脚本的读取范围读取模型，`ctx.calc` 在其上运行工程计算，`ctx.read` 运行插件的派生读取（配电箱负载、重新平衡和房间模板方案、风管尺寸建议、目录），`ctx.propose` / `ctx.acceptGhosts` 按规范间距放置设备，而工具包的规划器（`documents.autoTag`、`autoDimension`、`packSheet`、`oneLine`、`scheduleRows`、`checks.clashes`、`building.surfacesAt`）作用于脚本截至目前所持有的模型。脚本只导入 `@permitzip/bim-script` 并密封运行：不接触文件、网络或宿主服务。

## 汇总

| | 已覆盖 | 部分覆盖 | 宿主步骤 | 缺失 |
| --- | ---: | ---: | ---: | ---: |
| 之前（11 月 7 日，变革开始时） | 108 | 22 | 21 | 8 |
| 脚本优先之后（PR #3358） | 114 | 23 | 21 | 1 |
| 现在（脚本 API 缺口已补齐） | 138 | 0 | 21 | 0 |

**已覆盖**：脚本今天就能完成同样的工作。**部分覆盖**：脚本完成了大部分工作；备注说明缺什么。**宿主步骤**：该任务需要宿主应用（渲染、打印、出图、另一家公司的云端、用 AI 读图、宿主存储的构件库），因此按设计保留为工具或宿主动作。**缺失**：脚本 API 中还没有。

| 家庭 | 工具数 | 已覆盖 | 部分覆盖 | 宿主步骤 | 缺失 |
| --- | ---: | ---: | ---: | ---: | ---: |
| core（核心） | 27 | 19 | 0 | 8 | 0 |
| drafting（制图） | 17 | 17 | 0 | 0 | 0 |
| ducts-pipes（风管与管道） | 20 | 20 | 0 | 0 | 0 |
| electrical（电气） | 18 | 18 | 0 | 0 | 0 |
| plumbing（给排水） | 5 | 5 | 0 | 0 | 0 |
| views-sheets（视图与图纸） | 18 | 17 | 0 | 1 | 0 |
| coordination（协调） | 16 | 10 | 0 | 6 | 0 |
| groups-phases（组与阶段） | 15 | 15 | 0 | 0 | 0 |
| parts（构件） | 11 | 6 | 0 | 5 | 0 |
| calcs（计算） | 8 | 8 | 0 | 0 | 0 |
| schedules（明细表） | 4 | 3 | 0 | 1 | 0 |
| **合计** | **159** | **138** | **0** | **21** | **0** |

`core` 家庭是目录核心包减去已位于默认列表中的四个读取；`scripts` 家庭完全位于默认列表中。

## core

| 工具 | 脚本等价物 | 状态 | 备注 |
| --- | --- | --- | --- |
| `bim_schedule_read` | `documents.scheduleRows(ctx, schedule)`：按列的单元格（SI）、合计、行数 | 已覆盖 | 配电箱（panel）和馈线（feeder）表单是插件读取（`electrical.loads`）；脚本已覆盖 → 退役候选（维护者决定） |
| `bim_list_part_types` | `parts.starterTypes(ctx, words)` 和 `ctx.model.partTypes()` | 已覆盖 | 企业构件库（firm library）中保存的类型属于 `bim_list_firm_parts`，一个宿主读取；脚本已覆盖 → 退役候选（维护者决定） |
| `bim_list_levels` | `bim_query_elements` kind level；脚本中的 `ctx.model.levels()` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_list_views_and_sheets` | `bim_query_elements` kind view / sheet | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_list_linked_models` | `bim_query_elements`（链接引用是元素） | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_surfaces_at` | `building.surfacesAt(ctx, { at, level } \| { element })` | 已覆盖 | 模型自身的表面；链接模型的面来自宿主的链接；脚本已覆盖 → 退役候选（维护者决定） |
| `bim_describe_commands` | `bim_script_reference({ command })` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_preview_part_edit` | `bim_run_script`（每次脚本运行都是预览） | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_preview_route_edit` | `bim_run_script` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_preview_views_sheets_edit` | `bim_run_script` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_apply_views_sheets_edit` | `bim_apply_output` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_render_view_image` | 无 | 宿主步骤 | 绘制图片需要宿主的渲染器 |
| `bim_render_sheet_image` | 无 | 宿主步骤 | 绘制图片需要宿主的渲染器 |
| `bim_print_sheet_pdf` | 无 | 宿主步骤 | 打印通过宿主写文件 |
| `bim_print_view_pdf` | 无 | 宿主步骤 | 打印通过宿主写文件 |
| `bim_print_set_pdf` | 无 | 宿主步骤 | 打印通过宿主写文件 |
| `bim_issue_set` | 无 | 宿主步骤 | 出图在宿主中记录一个集合及其文件 |
| `bim_place_part` | `equipment.place`；ctx.edit: `place_part` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_move_elements` | ctx.edit: `move_elements` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_rotate_elements` | ctx.edit: `rotate_elements` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_copy_elements` | ctx.edit: `copy_elements` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_delete_elements` | ctx.edit: `delete_elements` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_parameters` | ctx.edit: `set_parameters` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_move_wall` | ctx.edit: `move_wall` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_lint_configure` | 无 | 宿主步骤 | lint 设置由宿主存储 |
| `bim_lint_check` | 脚本模型上的 `checks.clashes(ctx, { ruleset })` | 已覆盖 | 链接模型的元素和已接受的发现（finding）属于宿主；脚本已覆盖 → 退役候选（维护者决定） |
| `bim_status_snapshot` | `bim_model_summary` 和 `checks.clashes`（针对模型的构件部分） | 宿主步骤 | 打印和出图是宿主的记录 |

## drafting

| 工具 | 脚本等价物 | 状态 | 备注 |
| --- | --- | --- | --- |
| `bim_list_view_annotations` | `bim_query_elements`（视图的图纸条目） | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_add_dimension` | `documents.dimension`；ctx.edit: `add_drawing_item` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_auto_dimension` | `documents.autoDimension(ctx, { view, elements, mode })` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_add_tag` | `documents.tag`；ctx.edit: `add_drawing_item` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_preview_auto_tag` | `bim_run_script` 中的 `documents.autoTag`（运行即预览） | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_auto_tag_view` | `documents.autoTag(ctx, { view, categories })` | 已覆盖 | 同一规划器：标签彼此错开放置；脚本已覆盖 → 退役候选（维护者决定） |
| `bim_add_note` | ctx.edit: `create_text_note` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_edit_annotation` | ctx.edit: `update_drawing_item`、`delete_drawing_item`、`move_text_note`、`delete_text_note` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_tag_text` | ctx.edit: `set_tag_text` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_list_tag_styles` | `documents.tagStyles(ctx)`、`documents.tagStylePresets(ctx)`、`documents.tagFields(ctx)`（或 `bim_query_elements` `kind: "organization"`） | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_save_tag_style` | `documents.tagStyle(ctx, { preset } \| { name, lines })`、`documents.setTagStyle`、`documents.deleteTagStyle` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_apply_tag_style` | `documents.assignTagStyle(ctx, tagIds, styleId)` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_list_detail_components` | `documents.detailLibrary(ctx)` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_draw_detail` | ctx.edit: `add_drawing_item` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_modify_detail` | ctx.edit: `update_drawing_item` | 已覆盖 | 修剪、延伸和圆角几何由脚本自行计算；脚本已覆盖 → 退役候选（维护者决定） |
| `bim_copy_detail_items` | ctx.edit: `copy_drawing_items` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_detail_group` | ctx.edit: `update_drawing_item` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |

## ducts-pipes

| 工具 | 脚本等价物 | 状态 | 备注 |
| --- | --- | --- | --- |
| `bim_route_run` | `routes.along`、`routes.branch`、`routes.drop`；ctx.edit: `route_run` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_connect_runs` | `routes.connectInto`；ctx.edit: `connect_runs`、`auto_connect_runs` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_disconnect_run` | ctx.edit: `disconnect_run` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_route_flex` | ctx.edit: `route_flex`、`route_into_flex` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_resize_run` | ctx.edit: `resize_run` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_slide_branch` | ctx.edit: `slide_branch` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_terminal_airflow` | ctx.edit: `set_terminal_cfm` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_move_equipment` | ctx.edit: `move_equipment` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_resize_riser` | ctx.edit: `resize_riser` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_list_fitting_types` | `routes.fittingTypes(ctx, { domain, service })` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_swap_fitting` | ctx.edit: `swap_fitting`、`elbow_to_tee` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_offset_run` | ctx.edit: `offset_run` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_change_elevation` | ctx.edit: `change_elevation` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_split_run` | ctx.edit: `split_run` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_resize_stretch` | ctx.edit: `resize_stretch`、`stretch_to_side` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_drag_run` | ctx.edit: `drag_run` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_system_design` | ctx.edit: `set_system_design` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_duct_insulation` | ctx.edit: `set_run_insulation` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_slope` | 带 `slope` 的 `routes.along`；ctx.edit: `set_slope` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_place_pipe_accessory` | ctx.edit: `place_run_accessory` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |

## electrical

| 工具 | 脚本等价物 | 状态 | 备注 |
| --- | --- | --- | --- |
| `bim_electrical_report` | 每个配电箱 `ctx.read("electrical.loads", { panel })`，以及 `ctx.read("electrical.check")` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_read_panel` | 槽位用 `ctx.read("bim_read_panel", { panel })`，负载和相总计用 `ctx.read("electrical.loads")` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_electrical_catalog` | `ctx.read("electrical.catalog")`、`"electrical.feeder_proposal"`、`"electrical.check"` | 已覆盖 | 注明 NEC 版本；脚本已覆盖 → 退役候选（维护者决定） |
| `bim_propose_links_from_text` | `ctx.read("bim_propose_links_from_text")` | 已覆盖 | 读取模型中设备上输入的回路编号；不用 AI；脚本已覆盖 → 退役候选（维护者决定） |
| `bim_preview_circuit_edit` | `bim_run_script` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_create_circuit` | ctx.edit: `create_service_link`、`add_link_members` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_edit_circuit` | ctx.edit: `edit_service_link` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_add_to_circuit` | ctx.edit: `add_link_members` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_remove_from_circuit` | ctx.edit: `remove_link_members` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_feed_panel` | ctx.edit: `create_service_link`、`edit_service_link` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_rebalance_panel` | `ctx.read("electrical.rebalance_plan", { panel })`，然后 `ctx.editSteps(plan.command)` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_save_electrical_type` | ctx.edit: `save_catalog_entry` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_apply_circuit_template` | `ctx.read("electrical.circuit_template_plan", { template, units })`，然后 `ctx.editSteps(plan.command)` | 已覆盖 | 脚本为每个单位命名其配电箱；脚本已覆盖 → 退役候选（维护者决定） |
| `bim_preview_one_line` | `bim_run_script` 中的 `documents.oneLine`（运行即预览） | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_layout_one_line` | `documents.oneLine(ctx, { name, diagram } \| { name, live })` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_propose_receptacles` | `ctx.propose("electrical.receptacles", { typeId, roomIds, options })`，然后 `ctx.acceptGhosts` | 已覆盖 | NEC 210.52 间距或密度预设；注明版本；脚本已覆盖 → 退役候选（维护者决定） |
| `bim_accept_receptacles` | ctx.edit: `place_devices` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_place_service_layout` | ctx.edit: `place_service_layout` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |

## plumbing

| 工具 | 脚本等价物 | 状态 | 备注 |
| --- | --- | --- | --- |
| `bim_place_load_points` | ctx.edit: `create_load_point` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_edit_load_point` | ctx.edit: `edit_load_point`、`delete_load_points` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_save_connection_type` | ctx.edit: `save_connection_type` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_plumbing_catalog` | `ctx.read("bim_plumbing_catalog")` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_plumbing_design` | ctx.edit: `set_system_design`、`set_project_parameters` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |

## views-sheets

| 工具 | 脚本等价物 | 状态 | 备注 |
| --- | --- | --- | --- |
| `bim_create_view` | `documents.planView`、`documents.ceilingView`；ctx.edit: `create_view` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_view_properties` | ctx.edit: `set_view_properties`、`set_view_crop` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_rename_view` | ctx.edit: `rename_view` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_duplicate_view` | `documents.duplicateView`；ctx.edit: `duplicate_view` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_delete_view` | ctx.edit: `delete_view` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_create_sheet` | `documents.sheet`；ctx.edit: `create_sheet` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_sheet_properties` | `documents.setSheet`；ctx.edit: `set_sheet_properties` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_delete_sheet` | ctx.edit: `delete_sheet` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_place_viewport` | `documents.place`；ctx.edit: `place_viewport` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_edit_viewport` | `documents.setViewportTitle`（`title`：`with_line`、`no_scale`、`no_line`、`number_only`、`none`）；ctx.edit: `move_viewport`、`resize_viewport`、`set_viewport_scale`、`set_viewport_north_arrow`、`set_viewport_title`、`remove_viewport` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_preview_sheet_layout` | `bim_run_script` 中的 `documents.packSheet`（运行即预览） | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_auto_layout_sheet` | `documents.packSheet(ctx, sheet, { mode, fitScales })` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_issue_status` | 无 | 宿主步骤 | 出图状态由宿主的出图功能记录 |
| `bim_add_sheet_note` | ctx.edit: `create_text_note` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_edit_text_note` | `drafting.editNote`（或 ctx.edit: `edit_text_note`）；ctx.edit: `resize_text_note` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_create_3d_view` | `documents.view3d(ctx, spec)`（发出带类型单位、`lookFrom`、`fovDeg` 5–120°、`projection` 和 3D 裁剪的 `create_3d_view`） | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_3d_view_camera` | `documents.setCamera3d(ctx, view, camera)`（发出 `set_3d_view_camera`；保留未指定的字段，因此 `{ fovDeg }` 可干净地更新镜头） | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_3d_crop_box` | ctx.edit: `set_3d_crop_box` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |

## coordination

| 工具 | 脚本等价物 | 状态 | 备注 |
| --- | --- | --- | --- |
| `bim_browse_autodesk_docs` | 无 | 宿主步骤 | 通过宿主的连接读取另一家公司的云端 |
| `bim_link_from_autodesk_docs` | 无 | 宿主步骤 | 通过宿主的连接链接外部模型 |
| `bim_update_linked_model` | 无 | 宿主步骤 | 通过宿主的连接获取新版本 |
| `bim_unlink_linked_model` | 无 | 宿主步骤 | 宿主保留链接记录 |
| `bim_sync_linked_levels` | `building.levelSyncPlan` 和 `building.syncLevels` | 已覆盖 | 链接模型的楼层来自宿主的链接；脚本把它们作为值接收；脚本已覆盖 → 退役候选（维护者决定） |
| `bim_update_level` | ctx.edit: `update_level` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_create_level` | `building.level`；ctx.edit: `create_level` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_read_coordinates` | `bim_model_summary` / `bim_query_elements` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_preview_coordinates_edit` | `bim_run_script` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_project_origin` | ctx.edit: `set_project_origin` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_survey_point` | ctx.edit: `set_survey_point` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_true_north` | ctx.edit: `set_true_north` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_working_angle` | ctx.edit: `set_working_angle` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_lint_accept_finding` | 无 | 宿主步骤 | 已接受的发现由宿主存储 |
| `bim_lint_retract_acceptance` | 无 | 宿主步骤 | 已接受的发现由宿主存储 |
| `bim_trace_rooms` | `building.spaceInWalls`；ctx.edit: `place_space_in_walls` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |

## groups-phases

| 工具 | 脚本等价物 | 状态 | 备注 |
| --- | --- | --- | --- |
| `bim_list_groups_and_phases` | `bim_query_elements`（组、阶段） | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_preview_organization_edit` | `bim_run_script` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_create_group` | ctx.edit: `create_group` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_update_group` | ctx.edit: `update_group`、`lock_group`、`set_group_typical` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_delete_group` | ctx.edit: `delete_group` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_assign_to_group` | ctx.edit: `assign_elements_to_group` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_active_group_and_phase` | ctx.edit: `set_active_group`、`set_active_phase` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_create_phase` | ctx.edit: `create_phase` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_update_phase` | ctx.edit: `update_phase` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_element_phases` | ctx.edit: `set_element_phases`、`demolish_elements` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_view_organization` | ctx.edit: `set_view_properties` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_phase_filter` | ctx.edit: `create_phase_filter`、`update_phase_filter` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_delete_phase` | ctx.edit: `delete_phase` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_delete_phase_filter` | ctx.edit: `delete_phase_filter` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_element` | ctx.edit: `set_element_class`、`set_element_type`（`building.setType`）、`set_element_values` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |

## parts

| 工具 | 脚本等价物 | 状态 | 备注 |
| --- | --- | --- | --- |
| `bim_draft_part_from_cut_sheet` | 无 | 宿主步骤 | 在宿主上用 AI 读取剖面图 |
| `bim_read_picture_rows` | 无 | 宿主步骤 | 在宿主上用 AI 读取图片 |
| `bim_part_definition_example` | `bim_script_reference`（构件定义配方） | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_check_part_definition` | `PartBuilder.check`；`bim_check_output` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_read_part_definition` | 无 | 宿主步骤 | 企业构件库由宿主存储 |
| `bim_save_part_definition` | `ctx.parts.define` + `bim_save_part_type` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_list_firm_parts` | 无 | 宿主步骤 | 企业构件库由宿主存储 |
| `bim_save_firm_part` | 无 | 宿主步骤 | 企业构件库由宿主存储 |
| `bim_set_clearances` | `PartBuilder.clearance`；ctx.edit: `set_part_clearances` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_part_host` | ctx.edit: `set_part_host` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_mounting_plane` | ctx.edit: `set_mounting_plane`、`create_mounting_plane` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |

## calcs

| 工具 | 脚本等价物 | 状态 | 备注 |
| --- | --- | --- | --- |
| `bim_list_calcs` | `ctx.calcs()` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_run_calc` | `ctx.calc({ calc, inputs, …edition })` | 已覆盖 | 注明规范版本；宿主采用的规范无法从脚本读取；脚本已覆盖 → 退役候选（维护者决定） |
| `bim_suggest_duct_size` | `ctx.read("mechanical.duct_size", { cfm, shape, height_mm } \| { element_id })` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_pressure_report` | 脚本模型上的 `ctx.calc({ calc: "mech.duct_system_pressure" })` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_pipe_report` | `ctx.calc({ calc: "plumbing.pipe_system" })` 或 `plumbing.pressure_report` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_set_fitting_coefficient_override` | ctx.edit: `set_fitting_coefficient` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_size_pipes` | `ctx.calc({ calc: "plumbing.size_system" })`，然后 ctx.edit: `set_pipe_sizes` | 已覆盖 | 注明给排水或燃气规范版本；脚本已覆盖 → 退役候选（维护者决定） |
| `bim_service_from_equipment_list` | 从 `ctx.model` 读取负载的 `ctx.calc({ calc: "nec.service_size" })` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |

## schedules

| 工具 | 脚本等价物 | 状态 | 备注 |
| --- | --- | --- | --- |
| `bim_schedule_fields` | `documents.scheduleFields(ctx, classes)` | 已覆盖 | 企业自身的明细表构件库类别来自宿主的构件库（`bim_library`）；脚本已覆盖 → 退役候选（维护者决定） |
| `bim_schedule_define` | `documents.schedule`；ctx.edit: `create_view`、`edit_schedule` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_schedule_edit_cells` | ctx.edit: `set_element_values`、`set_parameters` | 已覆盖 | 脚本已覆盖 → 退役候选（维护者决定） |
| `bim_library` | 无 | 宿主步骤 | 明细表构件库由宿主存储 |

## 脚本 API 尚待补充的内容

没有了：每个工具要么已被脚本覆盖，要么按设计属于宿主步骤。

## 按设计保留为宿主步骤的内容

- `bim_render_view_image`：绘制图片需要宿主的渲染器。
- `bim_render_sheet_image`：绘制图片需要宿主的渲染器。
- `bim_print_sheet_pdf`：打印通过宿主写文件。
- `bim_print_view_pdf`：打印通过宿主写文件。
- `bim_print_set_pdf`：打印通过宿主写文件。
- `bim_issue_set`：出图在宿主中记录一个集合及其文件。
- `bim_lint_configure`：lint 设置由宿主存储。
- `bim_status_snapshot`：打印和出图是宿主的记录。
- `bim_set_issue_status`：出图状态由宿主的出图功能记录。
- `bim_browse_autodesk_docs`：通过宿主的连接读取另一家公司的云端。
- `bim_link_from_autodesk_docs`：通过宿主的连接链接外部模型。
- `bim_update_linked_model`：通过宿主的连接获取新版本。
- `bim_unlink_linked_model`：宿主保留链接记录。
- `bim_lint_accept_finding`：已接受的发现由宿主存储。
- `bim_lint_retract_acceptance`：已接受的发现由宿主存储。
- `bim_draft_part_from_cut_sheet`：在宿主上用 AI 读取剖面图。
- `bim_read_picture_rows`：在宿主上用 AI 读取图片。
- `bim_read_part_definition`：企业构件库由宿主存储。
- `bim_list_firm_parts`：企业构件库由宿主存储。
- `bim_save_firm_part`：企业构件库由宿主存储。
- `bim_library`：明细表构件库由宿主存储。

## 验证

`packages/bim-mcp/__tests__/core-only-tasks.test.ts` 在服务器上仅启用核心工具的情况下，运行各自的脚本完成以下任务：在每个图纸上放置平面图后创建图纸；在图纸上制作明细表；从其周围的墙体找到房间；构建、放置并为屋顶机组布设风管；为按给排水规范确定尺寸且带坡度的排水管布设路径；在平面图为构件添加标签。`packages/bim-mcp/__tests__/core-only-gaps.test.ts` 对那些需要插件工具的任务做同样的事：按规范间距布置插座、由房间模板创建的住宅单元回路（连同每个相的配电箱负载）、阶段重新平衡、每个风管都加标签和尺寸、紧凑排版图纸、一次线图（描述型和实时型）、按风量确定尺寸的风管、碰撞检查、来自链接模型的楼层、目录、以及根据其上方表面确定的风管高度。这些脚本就是 `bim_script_reference` 提供的工作示例。`packages/bim-mcp/__tests__/core-tool-budget.test.ts` 把默认列表保持在 10 个以内。
