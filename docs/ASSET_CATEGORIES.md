# Monetise iKasi — Asset Categories

Every image is placed in one category (the *Buildings* umbrella row is a roll-up; its files are listed under Business buildings, Residential houses, Taxi rank and Building condition states). Counts are **files**; "items" is how many separate sprites/icons/pieces the master files contain.

## 1. Summary

| Category | Master files | Sliced | Owner cuts | Runtime | Purpose |
|---|---|---|---|---|---|
| Township environment | 2 | - | - | - | Mood/reference scenes for the township look. Not game assets. |
| Roads and pavements | 1 | - | - | 28 | Ground layer of the map (road, dirt, pavement). |
| Environment props | 5 | - | - | - | Scatter props on the street; load-shedding props for the power-cut event. |
| Buildings (umbrella) | 45 | - | - | - | Roll-up of all building art. |
| Spaza interior props | 11 | - | - | - | Furniture/equipment shown inside or beside the spaza shop (build mode). |
| Business buildings | 12 | - | - | 3 | The player’s businesses, level 1 day view. |
| Residential houses | 8 | - | - | - | Neighbourhood/rental properties. |
| Taxi rank | 1 | - | - | - | Transport hub that drives walk-in traffic. |
| Characters | 1 | - | - | - | Generic customer and employee sprite sheets (static). |
| Character animations | 17 | - | - | - | Walk, idle, sit and work cycles. |
| Business-specific customers | 7 | - | - | - | Customers shown buying at a specific business. |
| Employees | 2 | - | - | - | Staff sprites by role. |
| Vehicles | 1 | - | - | - | Minibus taxis and delivery vehicles. |
| Products | 1 | - | - | 15 | Stock items shown in shop UI and stock panels. |
| UI panels | 1 | 29 | - | 29 | Window frames, headers, ornaments. |
| UI buttons | 2 | 44 | - | 44 | Action buttons (3 states) and square control buttons. |
| HUD elements | 3 | 20 | 12 | 50 | Top-bar stat bars, bottom navigation, HUD icons. |
| Dialogs and notifications | 5 | 14 | 14 | 14 | Popup frames, toasts, tooltips, customer emotes. |
| Progress bars | 1 | 16 | - | 16 | Bar frames and colour fills. |
| Additional icons | 28 | 8 | - | 29 | Loan, build, utility, reward and achievement icons. |
| Visual effects | 1 | - | - | - | Full-screen overlays and effects. |
| Building condition states | 24 | - | - | - | Night, damaged and under-construction versions of buildings. |
| App icon and splash screen | 5 | - | - | 1 | Launcher icon, logo, splash. |
| Reference sheets | 1 | - | - | - | Style guide and mock-ups; not for runtime. |
| Upstream (not Monetise art) | 28 (untouched) | - | - | - | Original Business Tycoon images, left untouched. |

Import copies (duplicates, not counted above): 120. Totals: masters 140 · sliced 131 · owner cuts 26 · runtime 229 · upstream 28.


## 2. Readiness of master files per category

Statuses apply to the master files. A sheet marked Ready has been sliced/exported, so its pieces are the deliverable.

| Category | Masters | Ready | Ready after export | Needs correction | Blocked / reference |
|---|---|---|---|---|---|
| Township environment | 2 | - | - | - | 2 |
| Roads and pavements | 1 | 1 | - | - | - |
| Environment props | 5 | - | 4 | 1 | - |
| Spaza interior props | 11 | - | 11 | - | - |
| Business buildings | 12 | 3 | 3 | 1 | 5 |
| Residential houses | 8 | - | 8 | - | - |
| Taxi rank | 1 | - | 1 | - | - |
| Characters | 1 | - | - | 1 | - |
| Character animations | 17 | - | 9 | 8 | - |
| Business-specific customers | 7 | - | 7 | - | - |
| Employees | 2 | - | 1 | 1 | - |
| Vehicles | 1 | - | - | - | 1 |
| Products | 1 | 1 | - | - | - |
| UI panels | 1 | 1 | - | - | - |
| UI buttons | 2 | 2 | - | - | - |
| HUD elements | 3 | 3 | - | - | - |
| Dialogs and notifications | 5 | 1 | 4 | - | - |
| Progress bars | 1 | 1 | - | - | - |
| Additional icons | 28 | 22 | 5 | 1 | - |
| Visual effects | 1 | - | 1 | - | - |
| Building condition states | 24 | - | 24 | - | - |
| App icon and splash screen | 5 | 1 | 3 | 1 | - |
| Reference sheets | 1 | - | - | - | 1 |

**Master totals:** Ready 36 · Ready after export 81 · Needs correction 14 · Blocked 6 · Reference 3.


## 3. Category detail


### Township environment

Mood/reference scenes for the township look. Not game assets.

2 master file(s), about 2 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `environment/roads/Township_environment_for_mobile_…_7f1ba31c.jpg` | ref.township_residential | 1 | Reference only | Opaque concept scene of a residential block + taxi rank. Filename contains a Unicode ellipsis. Not a road asset. |
| `environment/township/Mobile_business_tycoon_game_art_023489ad.jpg` | ref.township_businesses | 1 | Reference only | Opaque concept scene. Shows businesses (Fresh Cuts container barber, Shisha Nyama, repairs kiosk) that have no sprite yet. |

### Roads and pavements

Ground layer of the map (road, dirt, pavement).

1 master file(s), about 28 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `environment/pavements/Game_environment_tileset_design.png` | env.tileset_roads | 28 | Ready | runtime copy exported |

### Environment props

Scatter props on the street; load-shedding props for the power-cut event.

5 master file(s), about 62 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `environment/props/Game_props_for_business_tycoon_4dea4a96.png` | env.props | 58 | Needs correction | ~58 visually distinct props; 45 auto-detected regions because many touch/overlap. Needs manual slicing. |
| `environment/props/load-shedding/Illustrated_backup_generator_gam__a48d7076_2K.png` | prop.generator | 1 | Ready after export | transparent single image; trim, scale, atlas |
| `environment/props/load-shedding/Lit_candle_in_holder_a193d400_2K.png` | prop.candle | 1 | Ready after export | transparent single image; trim, scale, atlas |
| `environment/props/load-shedding/Rechargeable_LED_emergency_lamp___c38111d1_2K.png` | prop.led_lamp | 1 | Ready after export | transparent single image; trim, scale, atlas |
| `environment/props/load-shedding/Streetlight_dimmed_during_load_s__eb038317_2K.png` | prop.streetlight_dimmed | 1 | Ready after export | transparent single image; trim, scale, atlas |

### Spaza interior props

Furniture/equipment shown inside or beside the spaza shop (build mode).

11 master file(s), about 11 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `environment/props/spaza-interior/Bread_display_basket_game_prop_3a44f75e_2K.png` | prop.bread_rack | 1 | Ready after export | transparent single image; trim, scale, atlas |
| `environment/props/spaza-interior/Chest_freezer_game_prop_illustra__5ffdd88e_2K.png` | prop.chest_freezer | 1 | Ready after export | transparent single image; trim, scale, atlas |
| `environment/props/spaza-interior/Colorful_plastic_shopping_basket__268f03c4_2K.png` | prop.shopping_baskets | 1 | Ready after export | transparent single image; trim, scale, atlas |
| `environment/props/spaza-interior/Commercial_drinks_refrigerator_g__41b2ef9a_2K.png` | prop.drinks_fridge | 1 | Ready after export | transparent single image; trim, scale, atlas |
| `environment/props/spaza-interior/Hanging_snack_display_rack_a4d8ec91_2K.png` | prop.hanging_snack_rack | 1 | Ready after export | transparent single image; trim, scale, atlas |
| `environment/props/spaza-interior/Shop_weighing_scale_illustration_2e1c90ab_2K.png` | prop.weighing_scale | 1 | Ready after export | transparent single image; trim, scale, atlas |
| `environment/props/spaza-interior/Spaza_shop_product_display_rack_867e70c3_2K.png` | prop.product_display_rack | 1 | Ready after export | transparent single image; trim, scale, atlas |
| `environment/props/spaza-interior/Stacked_soda_crates_game_prop_11154e56_2K.png` | prop.soda_crates | 1 | Ready after export | transparent single image; trim, scale, atlas |
| `environment/props/spaza-interior/Storage_boxes_game_prop_illustra__3d71916d_2K.png` | prop.storage_boxes | 1 | Ready after export | transparent single image; trim, scale, atlas |
| `environment/props/spaza-interior/Wall-mounted_product_shelves_ill__b80c238e_2K.png` | prop.wall_shelves | 1 | Ready after export | transparent single image; trim, scale, atlas |
| `environment/props/spaza-interior/Water_bottle_storage_rack_a8714c3a_2K.png` | prop.water_rack | 1 | Ready after export | transparent single image; trim, scale, atlas |

### Business buildings

The player’s businesses, level 1 day view.

12 master file(s), about 12 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `buildings/barber-shop/Barber Shop.png` | building.barber_shop | 1 | Ready | runtime copy exported |
| `buildings/barber-shop/fresh-cuts-container/Create_container_barber_shop_bui__f076beb8_2K.png` | building.fresh_cuts.day | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/car-wash/Car Wash.png` | building.car_wash | 1 | Blocked (trademark) | IP: JoJo-branded water tanks |
| `buildings/kota-shop/Kota Shop.png` | building.kota_shop | 1 | Ready | runtime copy exported |
| `buildings/repairs-kiosk/Create_a_standalone_township_REPAIRS_749d194a_2K.png` | building.repairs.day | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/salon/Hair_salon_storefront.png` | building.salon | 1 | Blocked (trademark) | IP: DStv dish logo |
| `buildings/shisha-nyama/Create_South_African_township_bu__7d34f671_2K.png` | building.shisha_nyama.day | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/spaza/level-1/Spaza Shop 1.png` | building.spaza.l1 | 1 | Ready | runtime copy exported |
| `buildings/spaza/level-2/Spaza Shop 2.png` | building.spaza.l2 | 1 | Blocked (trademark) | IP: ice-cream freezer carries a Wall's/Heart-style logo |
| `buildings/spaza/level-3/Spaza Shop 3.png` | building.spaza.l3 | 1 | Blocked (trademark) | IP: Coca-Cola fridge, ice-cream freezer logo |
| `buildings/spaza/level-4/Spaza Shop 4.png` | building.spaza.l4 | 1 | Blocked (trademark) | IP: two Coca-Cola signs, Coca-Cola fridge, ice-cream freezer logo |
| `buildings/spaza/variants/Spaza_shop_game_asset_aba0ccd4_2K.png` | building.spaza.dark_variant | 1 | Needs correction | unclear level/state; owner decision |

### Residential houses

Neighbourhood/rental properties.

8 master file(s), about 8 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `buildings/houses/2D_illustrated_house_building_asset_55e6f567_2K.png` | building.house.modern_two_storey | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/houses/Corrugated_iron_house_asset_e0750488_2K.png` | building.house.corrugated | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/houses/Create_township_rental_property___c6939942_2K.png` | building.house.rental_rooms | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/houses/House_building_asset_for_game_39b474c8_2K.png` | building.house.blue_two_storey | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/houses/House_illustration_design_asset_2d76d391_2K.png` | building.house.orange_bungalow | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/houses/Illustrated_South_African_townsh__51e1128a_2K.png` | building.house.teal_cottage | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/houses/Illustrated_South_African_townsh__e95cc14a_2K.png` | building.house.brick_modern | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/houses/Township_house_game_asset_8022e2ca_2K.png` | building.house.brick_corrugated | 1 | Ready after export | per-asset scale factor and anchor calibration needed |

### Taxi rank

Transport hub that drives walk-in traffic.

1 master file(s), about 1 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `buildings/taxi-rank/Create_modular_taxi_rank_asset_4604aab2_2K.png` | building.taxi_rank | 1 | Ready after export | per-asset scale factor and anchor calibration needed |

### Characters

Generic customer and employee sprite sheets (static).

1 master file(s), about 9 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `characters/customers/A_character_sprite_collection.png` | char.customers | 9 | Needs correction | Single static pose each, front 3/4. 9 people, 8 regions (mother+child merged). Rect bounds overlap -> extract by alpha mask. |

### Character animations

Walk, idle, sit and work cycles.

17 master file(s), about 32 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `characters/animations/Create_sitting_sprite_sheet_b67233e1_2K.png` | anim.sitting | 1 | Needs correction | irregular layout / merged frames; manual slicing needed |
| `characters/animations/Walking_animation_sprite.png` | char.walk_a | 16 | Needs correction | ONE character (green/yellow jacket, bucket hat), 4 directions x 4 frames on a 680x383 cell grid. Not the same character as any on the customer/employee sheets and ~2.2x smaller. 4-dir only (engine paths are 8-dir). |
| `characters/animations/customers/Character_walking_animation_spri__4586d613_2K.png` | anim.customer_walk_a | 1 | Ready after export | regular 12x4 grid; slice by grid; 4 screen directions |
| `characters/animations/customers/Character_walking_animation_spri__72cd4996_2K.png` | anim.customer_walk_b | 1 | Ready after export | regular 10x4 grid; slice by grid; 4 screen directions |
| `characters/animations/customers/Character_walking_animation_spri__8595d254_2K.png` | anim.customer_walk_c | 1 | Needs correction | irregular layout / merged frames; manual slicing needed |
| `characters/animations/customers/Create_walking_animation_sprite___08ee53f4_2K.png` | anim.customer_walk_d | 1 | Ready after export | regular 12x4 grid; slice by grid; 4 screen directions |
| `characters/animations/customers/Create_walking_animation_sprite___0b602ed8_2K.png` | anim.customer_walk_e | 1 | Ready after export | regular 12x4 grid; slice by grid; 4 screen directions |
| `characters/animations/customers/Create_walking_animation_sprite___0c077635_2K.png` | anim.customer_walk_f | 1 | Ready after export | regular 12x4 grid; slice by grid; 4 screen directions |
| `characters/animations/customers/Create_walking_animation_sprite___23bfa90c_2K.png` | anim.customer_walk_g | 1 | Ready after export | regular 10x4 grid; slice by grid; 4 screen directions |
| `characters/animations/customers/Create_walking_animation_sprite___4a7b5fb8_2K.png` | anim.customer_walk_h | 1 | Needs correction | irregular layout / merged frames; manual slicing needed |
| `characters/animations/customers/Create_walking_animation_sprite___518710ec_2K.png` | anim.customer_walk_i | 1 | Ready after export | regular 10x4 grid; slice by grid; 4 screen directions |
| `characters/animations/customers/Create_walking_animation_sprite___618408d6_2K.png` | anim.customer_walk_j | 1 | Ready after export | regular 12x4 grid; slice by grid; 4 screen directions |
| `characters/animations/employees/Barber_walking_animation_sprite___84f03e28_2K.png` | anim.barber_walk | 1 | Ready after export | regular 10x4 grid (40 frames); slice by grid; 4 screen directions |
| `characters/animations/employees/Create_employee_walking_animatio__f8b16ff9_2K.png` | anim.employee_walk | 1 | Needs correction | irregular layout / merged frames; manual slicing needed |
| `characters/animations/employees/Create_idle_animation_sprite_sheet_682a9853_2K.png` | anim.employees_idle | 1 | Needs correction | irregular layout / merged frames; manual slicing needed |
| `characters/animations/employees/Creating_business_animation_spri__203756fa_2K.png` | anim.business_actions | 1 | Needs correction | irregular layout / merged frames; manual slicing needed |
| `characters/animations/employees/Stylist_walking_animation_sprite__c2e43c17_2K.png` | anim.stylist_walk | 1 | Needs correction | irregular layout / merged frames; manual slicing needed |

### Business-specific customers

Customers shown buying at a specific business.

7 master file(s), about 7 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `characters/customers/Character_sprite_collecting_deli__61afcc11_2K.png` | char.customer.delivery_collector | 1 | Ready after export | single static pose; normalise scale per class |
| `characters/customers/Driver_buying_lunch_illustration_8df4c9d5_2K.png` | char.customer.driver_lunch | 1 | Ready after export | single static pose; normalise scale per class |
| `characters/customers/Illustrated_character_sprite_for__a566c0b0_2K.png` | char.customer.kota_buyer_hat | 1 | Ready after export | single static pose; normalise scale per class |
| `characters/customers/Parent_buying_food_character_sprite_ad408b67_2K.png` | char.customer.parent_food | 1 | Ready after export | single static pose; normalise scale per class |
| `characters/customers/Student_buying_kota_takeaway_sprite_171e141c_2K.png` | char.customer.student_kota | 1 | Ready after export | single static pose; normalise scale per class |
| `characters/customers/Worker_buying_food_at_takeaway_7b55f16a_2K.png` | char.customer.worker_food | 1 | Ready after export | single static pose; normalise scale per class |
| `characters/customers/Young_professional_collecting_ko__9b061907_2K.png` | char.customer.professional_kota | 1 | Ready after export | single static pose; normalise scale per class |

### Employees

Staff sprites by role.

2 master file(s), about 6 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `characters/employees/Business_employee_character_sprite.png` | char.employees | 5 | Needs correction | 5 employees, static front pose. ~40% taller than customers on their sheet. |
| `characters/employees/Create_character_sprite_for_game_da189a7c_2K.png` | char.employee.kota_cook_2 | 1 | Ready after export | single static pose; normalise scale per class |

### Vehicles

Minibus taxis and delivery vehicles.

1 master file(s), about 4 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `vehicles/Township_vehicle_sprite.png` | vehicles.sheet | 4 | Blocked (trademark) | 4 vehicles, one facing (south-east) each; baked purple ground shadows. IP: visible Toyota, Hyundai and Volkswagen badges |

### Products

Stock items shown in shop UI and stock panels.

1 master file(s), about 15 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `products/Spaza_shop_product_icon_collection.png` | items.products | 15 | Ready | runtime copy exported |

### UI panels

Window frames, headers, ornaments.

1 master file(s), about 29 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `ui/panels/Create_mobile_game_UI_assets_26f103e4.png` | ui.panels.frames | 29 | Ready | sliced and exported |

### UI buttons

Action buttons (3 states) and square control buttons.

2 master file(s), about 44 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `ui/buttons/Create_a_complete_illustrated_2D_10664441.png` | ui.buttons.states | 30 | Ready | sliced and exported |
| `ui/buttons/Create_mobile_game_interface_icons_13b0da4c.png` | ui.buttons.controls | 14 | Ready | sliced and exported |

### HUD elements

Top-bar stat bars, bottom navigation, HUD icons.

3 master file(s), about 35 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `ui/hud/Create_2D_UI_game_assets_76071c0e.png` | ui.hud.currency_bars | 12 | Ready | sliced and exported |
| `ui/icons/Create_game_navigation_icons_col…_5ea2b124.png` | ui.icons.navigation | 8 | Ready | sliced and exported |
| `ui/icons/Mobile_game_UI_asset_collection_20322ee9.jpg` | ui.icons | 15 | Ready | runtime copy exported |

### Dialogs and notifications

Popup frames, toasts, tooltips, customer emotes.

5 master file(s), about 18 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `ui/emotes/Create_mobile_game_UI_emote_0c569fb3_2K.png` | ui.emote.thought_bubble_empty | 1 | Ready after export | transparent single image; trim, scale, atlas |
| `ui/emotes/Create_mobile_game_emote_icon_dc736a72_2K.png` | ui.emote.shocked | 1 | Ready after export | transparent single image; trim, scale, atlas |
| `ui/emotes/Create_mobile_game_emote_icon_e9e4f17a_2K.png` | ui.emote.happy | 1 | Ready after export | transparent single image; trim, scale, atlas |
| `ui/emotes/Customer_frustration_mobile_game__c2df0ddb_2K.png` | ui.emote.frustrated | 1 | Ready after export | transparent single image; trim, scale, atlas |
| `ui/panels/Create_2D_game_popup_frames_56bc97c8.png` | ui.panels.popups_toasts | 14 | Ready | sliced and exported |

### Progress bars

Bar frames and colour fills.

1 master file(s), about 16 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `ui/hud/Create_UI_progress_bar_assets_bc11274a.png` | ui.hud.progress_bars | 16 | Ready | sliced and exported |

### Additional icons

Loan, build, utility, reward and achievement icons.

28 master file(s), about 42 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `ui/achievements/Create_illustrated_business_achi…_7e0b733a_2K.jpg` | ui.achievements.badges | 8 | Needs correction | opaque JPG on dark grey; needs matting |
| `ui/icons/Creating_interface_icon_for_busi__8ad2cf84_2K.png` | ui.icon.build_in_progress | 1 | Ready after export | Transparent PNG; check cut-out edges |
| `ui/icons/Creating_loan_application_icon_1fbba055_2K.png` | ui.icon.loan_application | 1 | Ready after export | transparent single image; trim, scale, atlas |
| `ui/icons/Creating_transport_interface_icon_6606bf69_2K.png` | ui.icon.transport_works | 1 | Ready after export | Minibus front small; check badge at full res |
| `ui/icons/Electricity_outage_warning_icon___2e888f97_2K.png` | ui.icon.power_outage | 1 | Ready after export | transparent single image; trim, scale, atlas |
| `ui/icons/Electricity_warning_icon_game_UI_fbd43236_2K.png` | ui.icon.power_warning | 1 | Ready after export | transparent single image; trim, scale, atlas |
| `ui/icons/rewards/Creating_illustrated_game_reward…_465f46f2.png` | ui.icons.rewards | 8 | Ready | sliced and exported |
| `ui/icons/tiles/Create_MONETISE_iKasi_room_icon_3da377df_2K.jpg` | ui.icon.room | 1 | Ready | matted to transparent and exported (icons_ext) |
| `ui/icons/tiles/Create_bank_icon_interface_f4b7273a_2K.jpg` | ui.icon.bank | 1 | Ready | matted to transparent and exported (icons_ext) |
| `ui/icons/tiles/Create_community_event_icon_858d896e_2K.jpg` | ui.icon.community_event | 1 | Ready | matted to transparent and exported (icons_ext) |
| `ui/icons/tiles/Create_construction_interface_icon_5b06040b_2K.jpg` | ui.icon.construction | 1 | Ready | matted to transparent and exported (icons_ext) |
| `ui/icons/tiles/Create_daily_challenge_icon_5a9695eb_2K.jpg` | ui.icon.daily_challenge | 1 | Ready | matted to transparent and exported (icons_ext) |
| `ui/icons/tiles/Create_festival_interface_icon_0b669f4d_2K.jpg` | ui.icon.festival | 1 | Ready | matted to transparent and exported (icons_ext) |
| `ui/icons/tiles/Create_furniture_interface_icon_fcc3ac4f_2K.jpg` | ui.icon.furniture | 1 | Ready | matted to transparent and exported (icons_ext) |
| `ui/icons/tiles/Create_interface_decoration_icon_8ec84236_2K.jpg` | ui.icon.decoration | 1 | Ready | matted to transparent and exported (icons_ext) |
| `ui/icons/tiles/Create_interface_icon_685d771d_2K.jpg` | ui.icon.repairs | 1 | Ready | matted to transparent and exported (icons_ext) |
| `ui/icons/tiles/Create_interface_icon_design_e5f46271_2K.jpg` | ui.icon.living_room | 1 | Ready | matted to transparent and exported (icons_ext) |
| `ui/icons/tiles/Create_interface_icon_for_build_3bfc2cb6_2K.jpg` | ui.icon.build_house | 1 | Ready | matted to transparent and exported (icons_ext) |
| `ui/icons/tiles/Create_interface_repayment_icon_11d29ed9_2K.jpg` | ui.icon.repayment | 1 | Ready | matted to transparent and exported (icons_ext) |
| `ui/icons/tiles/Create_loan_approved_interface_icon_3ec8ca53_2K.jpg` | ui.icon.loan_approved | 1 | Ready | matted to transparent and exported (icons_ext) |
| `ui/icons/tiles/Create_loan_overdue_icon_46a1b6d4_2K.jpg` | ui.icon.loan_overdue | 1 | Ready | matted to transparent and exported (icons_ext) |
| `ui/icons/tiles/Create_monetise_ikasi_icon_41f01dd3_2K.jpg` | ui.icon.decoration_b | 1 | Ready | matted to transparent and exported (icons_ext) |
| `ui/icons/tiles/Create_monetise_ikasi_icon_8bab4ed5_2K.jpg` | ui.icon.entertainment_venue | 1 | Ready | matted to transparent and exported (icons_ext) |
| `ui/icons/tiles/Create_monetise_ikasi_interest_icon_215ef1a8_2K.jpg` | ui.icon.interest | 1 | Ready | matted to transparent and exported (icons_ext) |
| `ui/icons/tiles/Create_promotion_interface_icon_a72fcbff_2K.jpg` | ui.icon.promotion | 1 | Ready | matted to transparent and exported (icons_ext) |
| `ui/icons/tiles/Create_retail_build_icon_0f8524ee_2K.jpg` | ui.icon.retail_build | 1 | Ready | matted to transparent and exported (icons_ext) |
| `ui/icons/tiles/Create_upgrade_build_icon_96e9d4e4_2K.jpg` | ui.icon.upgrade_build | 1 | Ready | matted to transparent and exported (icons_ext) |
| `ui/icons/tiles/Create_utility_interface_icon_7ade1e9b_2K.jpg` | ui.icon.utilities | 1 | Ready | matted to transparent and exported (icons_ext) |

### Visual effects

Full-screen overlays and effects.

1 master file(s), about 1 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `ui/overlays/Darkened_twilight_overlay_for_game_55f873f2_2K.png` | ui.overlay.twilight_vignette | 1 | Ready after export | full-frame 2048 px overlay; heavy; rebuild small if allowed |

### Building condition states

Night, damaged and under-construction versions of buildings.

24 master file(s), about 24 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `buildings/barber-shop/construction/Building_under_construction_scaf__8d1e2e97_2K.png` | building.barber_shop.construction | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/barber-shop/damaged/Create_damaged_building_state_bcd6f2f2_2K.png` | building.barber_shop.damaged | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/barber-shop/fresh-cuts-container/construction/Creating_building_under_construc__9c9b3a5f_2K.png` | building.fresh_cuts.construction | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/barber-shop/fresh-cuts-container/damaged/Create_damaged_building_state_f8bba40f_2K.png` | building.fresh_cuts.damaged | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/barber-shop/fresh-cuts-container/night/Create_building_night_state_19f4efa2_2K.png` | building.fresh_cuts.night | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/barber-shop/night/Create_night_building_state_6af00f6a_2K.png` | building.barber_shop.night | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/car-wash/construction/Building_under_construction_1983a96e_2K.png` | building.car_wash.construction | 1 | Ready after export | pairs with the IP-blocked base building; per-asset scale and anchor needed |
| `buildings/car-wash/damaged/Create_damaged_building_state_3d7594c8_2K.png` | building.car_wash.damaged | 1 | Ready after export | pairs with the IP-blocked base building; per-asset scale and anchor needed |
| `buildings/car-wash/night/Create_building_night_state_fb6f6bc1_2K.png` | building.car_wash.night | 1 | Ready after export | pairs with the IP-blocked base building; per-asset scale and anchor needed |
| `buildings/kota-shop/construction/Building_under_construction_scaf__f5ca8ae5_2K.png` | building.kota_shop.construction | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/kota-shop/damaged/Create_damaged_building_state_9fdd3afd_2K.png` | building.kota_shop.damaged | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/kota-shop/night/Create_building_night_state_79da1c36_2K.png` | building.kota_shop.night | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/repairs-kiosk/construction/Building_under_construction_scaf__a6a8bcc0_2K.png` | building.repairs.construction | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/repairs-kiosk/damaged/Create_damaged_building_state_310dc4e2_2K.png` | building.repairs.damaged | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/repairs-kiosk/night/Create_building_night_state_ae9d8810_2K.png` | building.repairs.night | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/salon/construction/Building_under_construction_with__f1d418ce_2K.png` | building.salon.construction | 1 | Ready after export | pairs with the IP-blocked base building; per-asset scale and anchor needed |
| `buildings/salon/damaged/Create_damaged_building_state_4153f6ba_2K.png` | building.salon.damaged | 1 | Ready after export | pairs with the IP-blocked base building; per-asset scale and anchor needed |
| `buildings/salon/night/Create_building_night_state_c629e40b_2K.png` | building.salon.night | 1 | Ready after export | pairs with the IP-blocked base building; per-asset scale and anchor needed |
| `buildings/shisha-nyama/construction/Building_under_construction_with__04f4bc19_2K.png` | building.shisha_nyama.construction | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/shisha-nyama/damaged/Create_damaged_building_state_44b9b630_2K.png` | building.shisha_nyama.damaged | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/shisha-nyama/night/Building_night_lighting_design_9207fc7c_2K.png` | building.shisha_nyama.night | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/spaza/construction/Building_under_construction_with__b223c34c_2K.png` | building.spaza.construction | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/spaza/damaged/Creating_damaged_building_state_d07421f3_2K.png` | building.spaza.damaged | 1 | Ready after export | per-asset scale factor and anchor calibration needed |
| `buildings/spaza/night/Create_building_night_state_9c3d514c_2K.png` | building.spaza.night | 1 | Ready after export | per-asset scale factor and anchor calibration needed |

### App icon and splash screen

Launcher icon, logo, splash.

5 master file(s), about 5 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `branding/app-icon/Create_app_icon_39ece19a_2K.jpg` | branding.app_icon.b | 1 | Ready after export | opaque full-bleed master; 192/512/maskable sizes still to be made |
| `branding/app-icon/Design_mobile_game_app_icon_742e2193_2K.jpg` | branding.app_icon.c | 1 | Ready after export | opaque full-bleed master; 192/512/maskable sizes still to be made |
| `branding/app-icon/Design_mobile_game_app_icon_990d0dfc_2K.jpg` | branding.app_icon.d | 1 | Ready after export | opaque full-bleed master; 192/512/maskable sizes still to be made |
| `branding/app-icon/Monetise_iKasi_mobile_game_icon.jpg` | branding.app_icon | 1 | Needs correction | Opaque JPG with white margin and baked rounded-square; cannot be used directly as a maskable PWA/Android icon. |
| `branding/logo/Monetise_iKasi_logo.png` | branding.logo | 1 | Ready | runtime copy exported |

### Reference sheets

Style guide and mock-ups; not for runtime.

1 master file(s), about 1 item(s).

| Master | Id | Items | Status | Note |
|---|---|---|---|---|
| `branding/style-guide/Create_a_premium_2D_illustrated_865c970c.jpg` | ref.ui_style_guide | 1 | Reference only | Opaque mock-up JPG. Palette: #FDF8F0 cream, #2A2724 charcoal, #FF6B00 orange, #10B981 green, #0EA5E9 blue, #F59E0B yellow. Reference only |
