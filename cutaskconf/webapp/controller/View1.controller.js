sap.ui.define([
    "sap/ui/core/mvc/Controller",
    "sap/ui/model/json/JSONModel",
    "sap/m/MessageToast",
    "sap/m/MessageBox",
    "sap/ui/model/Filter",
    "sap/ui/model/FilterOperator"
], function (Controller, JSONModel, MessageToast, MessageBox, Filter, FilterOperator) {
    "use strict";

    return Controller.extend("com.ivanagro.cutaskconf.controller.View1", {

        onInit: function () {
            this.getView().setModel(new JSONModel({
                warehouses: []
            }), "vh");

            this.getView().setModel(new JSONModel(this._getInitialFiltersModelData()), "filters");
            this.getView().setModel(new JSONModel(this._getInitialAppModelData()), "app");

            this._csrfTokens = {};
            this._getUserFromAppRouter();
        },

        _getInitialFiltersModelData: function () {
            return {
                storageLocation: "",
                batch: "",

                /*
                 * Campo Código EAN / código escaneado.
                 * Este valor NO se debe reemplazar por el material.
                 * Debe conservar exactamente lo que el usuario digitó o escaneó.
                 */
                productInputCode: "",

                /*
                 * Código real del material resuelto.
                 * Este es el valor que se envía en ProductName a SAP.
                 */
                product: "",

                /*
                 * Nombre/descripción del material resuelto.
                 */
                productName: "",

                /*
                 * Código EAN real consultado/resuelto.
                 * Este campo se muestra en "Código EAN / código escaneado".
                 * No se debe reemplazar por el material.
                 */
                productEanCode: "",

                /*
                 * Campo Material visible en pantalla.
                 * Debe mostrarse diferente al código escaneado:
                 * CODIGO_MATERIAL - NOMBRE_MATERIAL
                 */
                productDisplay: "",

                // Ubicación origen.
                location: "",

                // Flujo BIN to BIN.
                createBinToBin: false,
                binToBinQuantity: "",
                destinationLocation: ""
            };
        },

        _getInitialAppModelData: function () {
            return {
                busy: false,

                tasks: [],
                tasksCount: 0,
                selectedTasks: [],
                selectedCount: 0,

                stockList: [],
                stockCount: 0,
                totalStockAvailable: 0,
                stockUnit: "",
                stockAlreadyConsulted: false,
                stockCriteriaKey: "",

                currentScreen: "main",

                confirmItems: [],
                confirmIndex: 0,
                confirmTotal: 0,
                confirmCurrent: {},
                allConfirmed: false,
                processingConfirm: false,

                productState: "None",
                productStateText: "",
                productMessage: "",
                productMessageType: "Information",
                showProductMessage: false,

                userEmail: "",
                userId: "",
                userDisplayName: ""
            };
        },

        /* =========================================================== */
        /* Usuario AppRouter                                           */
        /* =========================================================== */

        _getUserFromAppRouter: function () {
            var oAppModel = this.getView().getModel("app");

            fetch("./user-api/currentUser", {
                method: "GET",
                credentials: "include"
            })
                .then(function (oResponse) {
                    if (!oResponse.ok) {
                        throw new Error("No fue posible consultar user-api/currentUser");
                    }

                    return oResponse.json();
                })
                .then(function (oUser) {
                    oAppModel.setProperty("/userEmail", oUser.email || "");
                    oAppModel.setProperty("/userId", oUser.name || "");
                    oAppModel.setProperty("/userDisplayName", oUser.displayName || "");
                })
                .catch(function (oError) {
                    console.warn("No fue posible obtener usuario por AppRouter", oError);
                });
        },

        /* =========================================================== */
        /* Navegación                                                  */
        /* =========================================================== */

        onStepChange: function (oEvent) {
            var sKey = oEvent.getParameter("key");
            var oAppModel = this.getView().getModel("app");
            var aConfirmItems = oAppModel.getProperty("/confirmItems") || [];

            if (sKey === "confirm" && !aConfirmItems.length) {
                MessageToast.show("Primero debe seleccionar tareas y continuar desde la Parte 1.");
                this._syncFlowTabBar(oAppModel.getProperty("/currentScreen"));
                return;
            }

            if (
                sKey === "main" &&
                oAppModel.getProperty("/currentScreen") === "confirm" &&
                !oAppModel.getProperty("/allConfirmed")
            ) {
                MessageToast.show("Use el botón Cancelar para salir de la confirmación.");
                this._syncFlowTabBar("confirm");
                return;
            }

            oAppModel.setProperty("/currentScreen", sKey);
            this._syncFlowTabBar(sKey);
        },

        _syncFlowTabBar: function (sKey) {
            var oIconTabBar = this.byId("flowTabBar");

            if (oIconTabBar) {
                oIconTabBar.setSelectedKey(sKey || "main");
            }
        },

        /* =========================================================== */
        /* Ayuda almacenes                                             */
        /* =========================================================== */

        onOpenWarehouseHelp: async function () {
            try {
                await this._loadWarehouses();
                this.byId("warehouseDialog").open();
            } catch (oError) {
                MessageBox.error(this._extractErrorMessage(oError, "No fue posible consultar los almacenes."));
            }
        },

        _loadWarehouses: async function () {
            var oVHModel = this.getView().getModel("vh");

            var oData = await this._requestByDataSource(
                "warehouseService",
                "GET",
                "",
                {
                    "$select": "EWMWarehouse",
                    "$orderby": "EWMWarehouse",
                    "sap-language": "ES"
                }
            );

            oVHModel.setProperty("/warehouses", Array.isArray(oData && oData.value) ? oData.value : []);
        },

        onSearchWarehouse: function (oEvent) {
            var sValue = oEvent.getParameter("value") || "";
            var oBinding = oEvent.getSource().getBinding("items");

            if (!oBinding) {
                return;
            }

            if (!sValue) {
                oBinding.filter([]);
                return;
            }

            oBinding.filter([
                new Filter("EWMWarehouse", FilterOperator.Contains, sValue)
            ]);
        },

        onConfirmWarehouse: function (oEvent) {
            var oSelectedItem = oEvent.getParameter("selectedItem");
            var oContext;
            var oSelectedWarehouse;

            if (!oSelectedItem) {
                return;
            }

            oContext = oSelectedItem.getBindingContext("vh");
            oSelectedWarehouse = oContext ? oContext.getObject() : null;

            if (oSelectedWarehouse && oSelectedWarehouse.EWMWarehouse) {
                this.getView().getModel("filters").setProperty("/storageLocation", oSelectedWarehouse.EWMWarehouse);
            }
        },

        onCancelWarehouse: function () {
            var oDialog = this.byId("warehouseDialog");
            var oBinding = oDialog ? oDialog.getBinding("items") : null;

            if (oBinding) {
                oBinding.filter([]);
            }
        },

        /* =========================================================== */
        /* Limpiar                                                     */
        /* =========================================================== */

        onClearFilters: function () {
            this.getView().getModel("filters").setData(this._getInitialFiltersModelData());
            this.getView().getModel("app").setData(this._getInitialAppModelData());

            this.getView().getModel("vh").setData({
                warehouses: []
            });

            this._clearTableSelection();
            this._closeContinueDialog();
            this._closeConfirmBusyDialog();
            this._syncFlowTabBar("main");

            this._getUserFromAppRouter();
        },

        /* =========================================================== */
        /* Producto / Material                                         */
        /* =========================================================== */

        onProductLiveChange: function () {
            var oFiltersModel = this.getView().getModel("filters");

            /*
             * Si el usuario vuelve a escribir, se limpia el código real resuelto.
             */
            oFiltersModel.setProperty("/product", "");
            oFiltersModel.setProperty("/productName", "");
            oFiltersModel.setProperty("/productEanCode", "");
            oFiltersModel.setProperty("/productDisplay", "");

            this._clearProductValidationState();
            this._clearStockData();
        },

        onValidateProduct: function () {
            var oView = this.getView();
            var oFiltersModel = oView.getModel("filters");
            var oFilters = oFiltersModel.getData();
            var oAppModel = oView.getModel("app");
            var sScannedCode = this._extractProductCodeFromDisplay(
                String(oFilters.productInputCode || oFilters.product || "").trim()
            );
            var that = this;

            if (!sScannedCode) {
                oFiltersModel.setProperty("/product", "");
                oFiltersModel.setProperty("/productName", "");
                oFiltersModel.setProperty("/productEanCode", "");
                oFiltersModel.setProperty("/productDisplay", "");
                this._clearProductValidationState();

                return Promise.resolve({
                    valid: true,
                    product: "",
                    productName: "",
                    productDisplay: "",
                    scannedCode: "",
                    eanCode: "",
                    type: ""
                });
            }

            oAppModel.setProperty("/productState", "Warning");
            oAppModel.setProperty("/productStateText", "Validando producto...");
            oAppModel.setProperty("/productMessage", "Validando el código ingresado.");
            oAppModel.setProperty("/productMessageType", "Warning");
            oAppModel.setProperty("/showProductMessage", true);

            return this._findProductByMaterialCode(sScannedCode)
                .then(function (oProduct) {
                    if (oProduct && oProduct.Product) {
                        /*
                         * Cuando el usuario digita/escanea el código de material,
                         * se consulta aparte el EAN real para mostrarlo en el campo
                         * Código EAN / código escaneado y en la tabla.
                         */
                        return that._findEanByMaterialCode(oProduct.Product)
                            .catch(function () {
                                return null;
                            })
                            .then(function (oEanData) {
                                return that._completeProductValidationSuccess(oProduct, sScannedCode, "MATERIAL", oEanData);
                            });
                    }

                    return that._findProductByEanCode(sScannedCode)
                        .then(function (oEanData) {
                            if (oEanData && oEanData.Product) {
                                return that._findProductByMaterialCode(oEanData.Product)
                                    .then(function (oProductFromEan) {
                                        var oFinalProduct = oProductFromEan || {
                                            Product: oEanData.Product,
                                            ProductStandardID: oEanData.ProductStandardID || sScannedCode
                                        };

                                        return that._completeProductValidationSuccess(
                                            oFinalProduct,
                                            sScannedCode,
                                            "EAN",
                                            oEanData
                                        );
                                    });
                            }

                            oFiltersModel.setProperty("/product", "");
                            oFiltersModel.setProperty("/productName", "");
                            oFiltersModel.setProperty("/productDisplay", "");
                            that._setProductValidationError(sScannedCode);

                            return {
                                valid: false,
                                product: "",
                                productName: "",
                                productDisplay: "",
                                scannedCode: sScannedCode,
                                eanCode: "",
                                type: ""
                            };
                        });
                })
                .catch(function (oError) {
                    oFiltersModel.setProperty("/product", "");
                    oFiltersModel.setProperty("/productName", "");
                    oFiltersModel.setProperty("/productDisplay", "");

                    oAppModel.setProperty("/productState", "Error");
                    oAppModel.setProperty("/productStateText", "No fue posible validar el producto");
                    oAppModel.setProperty(
                        "/productMessage",
                        that._extractErrorMessage(oError, "Error consultando el servicio de productos.")
                    );
                    oAppModel.setProperty("/productMessageType", "Error");
                    oAppModel.setProperty("/showProductMessage", true);

                    return {
                        valid: false,
                        product: "",
                        productName: "",
                        productDisplay: "",
                        scannedCode: sScannedCode,
                        eanCode: "",
                        type: ""
                    };
                });
        },

        _completeProductValidationSuccess: async function (oProduct, sScannedCode, sType, oEanData) {
            var oFiltersModel = this.getView().getModel("filters");
            var sProductCode = String(
                (oEanData && oEanData.Product) ||
                oProduct.Product ||
                ""
            ).trim();

            /*
             * EAN real:
             * Siempre viene de ProductUnitOfMeasureEAN.ProductStandardID.
             */
            var sResolvedEan = String(
                (oEanData && oEanData.ProductStandardID) ||
                ""
            ).trim();

            var sProductName = this._extractProductDescriptionFromV4Product(oProduct, "ES") ||
                this._extractProductDescriptionFromV4Product(oProduct, "S") ||
                await this._getProductDescriptionSafe(sProductCode);

            var sProductDisplay = this._buildProductDisplay(sProductCode, sProductName);

            /*
             * Código EAN / código escaneado:
             * - Si SAP devuelve ProductStandardID, se muestra ese EAN.
             * - Si no hay EAN, se conserva lo escaneado/digitado.
             *
             * Material:
             * - Siempre muestra Product + descripción.
             */
            oFiltersModel.setProperty("/productInputCode", sResolvedEan || String(sScannedCode || "").trim());
            oFiltersModel.setProperty("/productEanCode", sResolvedEan || "");
            oFiltersModel.setProperty("/product", sProductCode);
            oFiltersModel.setProperty("/productName", String(sProductName || "").trim());
            oFiltersModel.setProperty("/productDisplay", sProductDisplay);

            this._setProductValidationSuccess({
                scannedCode: sScannedCode,
                eanCode: sResolvedEan,
                product: sProductCode,
                productName: sProductName,
                productDisplay: sProductDisplay,
                type: sType,
                alternativeUnit: oEanData ? (oEanData.AlternativeUnit || "") : ""
            });

            return {
                valid: true,
                product: sProductCode,
                productName: sProductName,
                productDisplay: sProductDisplay,
                scannedCode: sScannedCode,
                eanCode: sResolvedEan,
                type: sType,
                alternativeUnit: oEanData ? (oEanData.AlternativeUnit || "") : ""
            };
        },

        _buildProductDisplay: function (sCode, sName) {
            sCode = String(sCode || "").trim();
            sName = String(sName || "").trim();

            if (!sCode) {
                return "";
            }

            if (sName) {
                return sCode + " - " + sName;
            }

            /*
             * No se debe dejar el campo Material exactamente igual al campo
             * Código EAN / código escaneado. Si SAP no devuelve descripción,
             * se muestra un texto claro para que el usuario sepa que faltó el nombre.
             */
            return sCode + " - Descripción no encontrada";
        },

        _extractProductCodeFromDisplay: function (sValue) {
            sValue = String(sValue || "").trim();

            if (sValue.indexOf(" - ") > -1) {
                return sValue.split(" - ")[0].trim();
            }

            return sValue;
        },

        _findProductByMaterialCode: function (sProductCode) {
            /*
             * API correcto del proyecto:
             * /sap/opu/odata4/sap/api_product/srvd_a2x/sap/product/0002/Product
             *
             * Se consulta igual a como estaba antes:
             * Product + _ProductDescription.
             */
            return this._requestByDataSource(
                "productService",
                "GET",
                "Product",
                {
                    "$filter": "Product eq '" + this._escapeODataString(sProductCode) + "'",
                    "$select": "Product",
                    "$expand": "_ProductDescription($select=ProductDescription,Language)",
                    "$top": "1",
                    "sap-language": "ES"
                }
            ).then(this._getFirstODataRecord.bind(this));
        },

        _findProductByEanCode: function (sEanCode) {
            /*
             * Servicio correcto para EAN:
             * /sap/opu/odata4/sap/api_product/srvd_a2x/sap/product/0003/ProductUnitOfMeasureEAN
             *
             * ProductStandardID = Código EAN
             * Product = Código material
             */
            return this._requestByDataSource(
                "productEanService",
                "GET",
                "ProductUnitOfMeasureEAN",
                {
                    "$filter": "ProductStandardID eq '" + this._escapeODataString(sEanCode) + "'",
                    "$select": "Product,AlternativeUnit,ProductStandardID,IsMainGlobalTradeItemNumber,InternationalArticleNumberCat",
                    "$top": "1",
                    "sap-language": "ES"
                }
            ).then(this._getFirstODataRecord.bind(this));
        },

        _findEanByMaterialCode: function (sProductCode) {
            /*
             * Consulta el EAN real por material usando ProductUnitOfMeasureEAN.
             * ProductStandardID = Código EAN.
             * Product = Código material.
             */
            return this._requestByDataSource(
                "productEanService",
                "GET",
                "ProductUnitOfMeasureEAN",
                {
                    "$filter": "Product eq '" + this._escapeODataString(sProductCode) + "'",
                    "$select": "Product,AlternativeUnit,ProductStandardID,IsMainGlobalTradeItemNumber,InternationalArticleNumberCat",
                    "$top": "20",
                    "sap-language": "ES"
                }
            ).then(function (oData) {
                var aItems = [];

                if (oData && Array.isArray(oData.value)) {
                    aItems = oData.value;
                } else if (oData && Array.isArray(oData.results)) {
                    aItems = oData.results;
                } else if (oData && oData.d && Array.isArray(oData.d.results)) {
                    aItems = oData.d.results;
                }

                /*
                 * Prioriza el EAN principal si SAP lo informa.
                 */
                return aItems.find(function (oItem) {
                    return !!oItem.IsMainGlobalTradeItemNumber &&
                        !!String(oItem.ProductStandardID || "").trim();
                }) || aItems.find(function (oItem) {
                    return !!String(oItem.ProductStandardID || "").trim();
                }) || null;
            });
        },

        _getProductDescriptionSafe: async function (sProductCode) {
            var oProductEs;
            var oProductS;
            var oProductEn;
            var sDescription;

            try {
                oProductEs = await this._findProductDescription(sProductCode, "ES");
                sDescription = this._extractProductDescriptionFromV4Product(oProductEs, "ES");

                if (!sDescription) {
                    oProductS = await this._findProductDescription(sProductCode, "S");
                    sDescription = this._extractProductDescriptionFromV4Product(oProductS, "S");
                }

                if (!sDescription) {
                    oProductEn = await this._findProductDescription(sProductCode, "EN");
                    sDescription = this._extractProductDescriptionFromV4Product(oProductEn, "EN");
                }

                return String(sDescription || "").trim();
            } catch (oError) {
                console.warn("No fue posible consultar nombre/descripción del material:", sProductCode, oError);
                return "";
            }
        },

        _findProductDescription: function (sProductCode, sLanguage) {
            /*
             * En API_PRODUCT OData V4 la descripción viene por navegación:
             * Product?$filter=Product eq '...'&$select=Product&$expand=_ProductDescription(...)
             */
            return this._requestByDataSource(
                "productDescriptionService",
                "GET",
                "Product",
                {
                    "$filter": "Product eq '" + this._escapeODataString(sProductCode) + "'",
                    "$select": "Product",
                    "$expand": "_ProductDescription($select=ProductDescription,Language)",
                    "$top": "1",
                    "sap-language": sLanguage || "ES"
                }
            )
                .then(this._getFirstODataRecord.bind(this))
                .catch(function () {
                    return this._requestByDataSource(
                        "productService",
                        "GET",
                        "Product",
                        {
                            "$filter": "Product eq '" + this._escapeODataString(sProductCode) + "'",
                            "$select": "Product",
                            "$expand": "_ProductDescription($select=ProductDescription,Language)",
                            "$top": "1",
                            "sap-language": sLanguage || "ES"
                        }
                    ).then(this._getFirstODataRecord.bind(this));
                }.bind(this));
        },

        _extractProductDescriptionFromV4Product: function (oProduct, sLanguage) {
            var aDescriptions;
            var oDescription;
            var sLang = String(sLanguage || "ES").toUpperCase();

            if (!oProduct) {
                return "";
            }

            if (oProduct.ProductDescription) {
                return String(oProduct.ProductDescription || "").trim();
            }

            aDescriptions = oProduct._ProductDescription;

            if (aDescriptions && Array.isArray(aDescriptions.value)) {
                aDescriptions = aDescriptions.value;
            }

            if (!Array.isArray(aDescriptions) || !aDescriptions.length) {
                return "";
            }

            /*
             * Algunos sistemas SAP devuelven idioma como ES y otros como S.
             * Se soportan ambos para evitar que Material quede sin nombre.
             */
            oDescription = aDescriptions.find(function (oItem) {
                var sItemLang = String(oItem.Language || "").toUpperCase();

                return sItemLang === sLang ||
                    (sLang === "ES" && sItemLang === "S") ||
                    (sLang === "S" && sItemLang === "ES");
            }) || aDescriptions.find(function (oItem) {
                return !!String(oItem.ProductDescription || "").trim();
            });

            return String((oDescription && oDescription.ProductDescription) || "").trim();
        },

        _resolveEanCodeByProduct: async function (sProductCode) {
            var oEanData;

            if (!String(sProductCode || "").trim()) {
                return "";
            }

            try {
                oEanData = await this._findEanByMaterialCode(sProductCode);

                if (oEanData && oEanData.ProductStandardID) {
                    return String(oEanData.ProductStandardID || "").trim();
                }
            } catch (oError) {
                /*
                 * No se bloquea el flujo normal por falta de EAN.
                 * Si no existe ProductUnitOfMeasureEAN o el material no tiene EAN,
                 * la tabla mostrará "No informado".
                 */
                console.warn("No fue posible consultar EAN/ProductStandardID para el material:", sProductCode, oError);
            }

            return "";
        },

        _enrichTasksWithEanCodes: async function (aTasks) {
            var that = this;
            var mCache = {};

            return Promise.all((aTasks || []).map(async function (oTask) {
                var sProduct = String(oTask.product || "").trim();

                oTask.productToSend = sProduct;

                if (!sProduct) {
                    oTask.eanCode = "";
                    oTask.productDisplay = sProduct;
                    return oTask;
                }

                if (!mCache[sProduct]) {
                    mCache[sProduct] = Promise.all([
                        that._resolveEanCodeByProduct(sProduct).catch(function () {
                            return "";
                        }),
                        that._getProductDescriptionSafe(sProduct).catch(function () {
                            return "";
                        })
                    ]);
                }

                var aResult = await mCache[sProduct];

                oTask.eanCode = aResult[0] || "";
                oTask.productName = aResult[1] || "";
                oTask.productDisplay = that._buildProductDisplay(sProduct, oTask.productName);

                return oTask;
            }));
        },

        _getFirstODataRecord: function (oData) {
            if (!oData) {
                return null;
            }

            if (Array.isArray(oData.value) && oData.value.length > 0) {
                return oData.value[0];
            }

            if (Array.isArray(oData.results) && oData.results.length > 0) {
                return oData.results[0];
            }

            if (oData.d && Array.isArray(oData.d.results) && oData.d.results.length > 0) {
                return oData.d.results[0];
            }

            return null;
        },

        _escapeODataString: function (sValue) {
            return String(sValue || "").replace(/'/g, "''");
        },

        _clearProductValidationState: function () {
            var oAppModel = this.getView().getModel("app");

            oAppModel.setProperty("/productState", "None");
            oAppModel.setProperty("/productStateText", "");
            oAppModel.setProperty("/productMessage", "");
            oAppModel.setProperty("/productMessageType", "Information");
            oAppModel.setProperty("/showProductMessage", false);
        },

        _setProductValidationSuccess: function (oData) {
            var oAppModel = this.getView().getModel("app");
            var sMessage;

            if (oData.type === "MATERIAL") {
                sMessage = oData.productName
                    ? "Material válido: " + oData.productDisplay + "."
                    : "El material " + oData.product + " existe.";
            } else {
                sMessage = oData.productName
                    ? "El código EAN corresponde al material " + oData.productDisplay + "."
                    : "El código EAN " + oData.eanCode + " corresponde al material " + oData.product + ".";
            }

            oAppModel.setProperty("/productState", "Success");
            oAppModel.setProperty("/productStateText", "Producto válido");
            oAppModel.setProperty("/productMessage", sMessage);
            oAppModel.setProperty("/productMessageType", "Success");
            oAppModel.setProperty("/showProductMessage", true);
        },

        _setProductValidationError: function (sScannedCode) {
            var oAppModel = this.getView().getModel("app");

            oAppModel.setProperty("/productState", "Error");
            oAppModel.setProperty("/productStateText", "Producto no encontrado");
            oAppModel.setProperty(
                "/productMessage",
                "El código " + sScannedCode + " no existe como material ni como código EAN."
            );
            oAppModel.setProperty("/productMessageType", "Error");
            oAppModel.setProperty("/showProductMessage", true);
        },

        /* =========================================================== */
        /* Checkbox BIN to BIN                                         */
        /* =========================================================== */

        onCreateBinToBinSelect: function (oEvent) {
            var bSelected = oEvent.getParameter("selected");
            var oFiltersModel = this.getView().getModel("filters");
            var oAppModel = this.getView().getModel("app");

            oFiltersModel.setProperty("/createBinToBin", bSelected);

            if (bSelected) {
                oAppModel.setProperty("/tasks", []);
                oAppModel.setProperty("/tasksCount", 0);
                oAppModel.setProperty("/selectedTasks", []);
                oAppModel.setProperty("/selectedCount", 0);
                oAppModel.setProperty("/confirmItems", []);
                oAppModel.setProperty("/confirmCurrent", {});
                oAppModel.setProperty("/allConfirmed", false);
                this._clearTableSelection();
            } else {
                oFiltersModel.setProperty("/binToBinQuantity", "");
                oFiltersModel.setProperty("/destinationLocation", "");
                this._clearStockData();
            }
        },

        onBinToBinQuantityLiveChange: function () {
            var oFilters = this.getView().getModel("filters").getData();
            var oAppModel = this.getView().getModel("app");
            var nQuantity = this._parseNumber(oFilters.binToBinQuantity);
            var nAvailable = this._parseNumber(oAppModel.getProperty("/totalStockAvailable"));

            if (nQuantity > 0 && nAvailable > 0 && nQuantity > nAvailable) {
                MessageToast.show("La cantidad ingresada supera el stock disponible.");
            }
        },

        _clearStockData: function () {
            var oAppModel = this.getView().getModel("app");

            oAppModel.setProperty("/stockList", []);
            oAppModel.setProperty("/stockCount", 0);
            oAppModel.setProperty("/totalStockAvailable", 0);
            oAppModel.setProperty("/stockUnit", "");
            oAppModel.setProperty("/stockAlreadyConsulted", false);
            oAppModel.setProperty("/stockCriteriaKey", "");
        },

        /* =========================================================== */
        /* Consulta tareas                                             */
        /* =========================================================== */

        onSearchTasks: async function () {
            var oView = this.getView();
            var oFilters = oView.getModel("filters").getData();

            if (oFilters.createBinToBin) {
                await this.onSearchStock();
                return;
            }

            var oAppModel = oView.getModel("app");
            var oProductValidation;
            var oData;
            var aTasks;

            try {
                oAppModel.setProperty("/busy", true);

                if (String(oFilters.productInputCode || oFilters.product || "").trim()) {
                    oProductValidation = await this.onValidateProduct();

                    if (!oProductValidation.valid) {
                        MessageBox.warning("Debe ingresar un material o código EAN válido antes de buscar tareas.");
                        return;
                    }

                    oFilters = oView.getModel("filters").getData();
                }

                oData = await this._requestTaskService(
                    "POST",
                    "ZC_EWM_TASKTOCONFIRM/com.sap.gateway.srvd_a2x.zc_ewm_tasktoconfirm.v0001.GetTasks",
                    {
                        "sap-language": "ES"
                    },
                    this._buildGetTasksPayload(oFilters)
                );

                aTasks = this._normalizeTaskListFromOData(oData);
                aTasks = await this._enrichTasksWithEanCodes(aTasks);

                oAppModel.setProperty("/tasks", aTasks);
                oAppModel.setProperty("/tasksCount", aTasks.length);
                oAppModel.setProperty("/selectedTasks", []);
                oAppModel.setProperty("/selectedCount", 0);
                oAppModel.setProperty("/currentScreen", "main");
                oAppModel.setProperty("/confirmItems", []);
                oAppModel.setProperty("/confirmIndex", 0);
                oAppModel.setProperty("/confirmTotal", 0);
                oAppModel.setProperty("/confirmCurrent", {});
                oAppModel.setProperty("/allConfirmed", false);
                oAppModel.setProperty("/processingConfirm", false);

                this._clearTableSelection();
                this._syncFlowTabBar("main");

                MessageToast.show(
                    aTasks.length > 0
                        ? "Se encontraron " + aTasks.length + " tarea(s)."
                        : "No se encontraron tareas."
                );
            } catch (oError) {
                MessageBox.error(this._extractErrorMessage(oError, "Ocurrió un error consultando las tareas."));
            } finally {
                oAppModel.setProperty("/busy", false);
            }
        },

        _buildGetTasksPayload: function (oFilters) {
            return {
                EWMWarehouse: String(oFilters.storageLocation || "").trim(),
                ProductName: String(oFilters.product || this._extractProductCodeFromDisplay(oFilters.productInputCode) || "").trim(),
                Batch: String(oFilters.batch || "").trim(),
                SourceStorageBin: String(oFilters.location || "").trim()
            };
        },

        _normalizeTaskListFromOData: function (oData) {
            var aValue = [];

            if (Array.isArray(oData)) {
                aValue = oData;
            } else if (oData && Array.isArray(oData.value)) {
                aValue = oData.value;
            } else if (oData && Array.isArray(oData.results)) {
                aValue = oData.results;
            } else if (oData && oData.d && Array.isArray(oData.d.results)) {
                aValue = oData.d.results;
            } else if (oData && Array.isArray(oData.GetTasks)) {
                aValue = oData.GetTasks;
            } else if (oData && oData.d && Array.isArray(oData.d.GetTasks)) {
                aValue = oData.d.GetTasks;
            } else if (oData && oData.value && typeof oData.value === "object") {
                aValue = [oData.value];
            } else if (oData && typeof oData === "object" && !oData.error) {
                aValue = [oData];
            }

            return aValue
                .filter(function (oTask) {
                    return oTask && typeof oTask === "object";
                })
                .map(this._normalizeTaskFromOData.bind(this));
        },

        _resolveReferenceDocumentFromTask: function (oTask) {
            /*
             * Documento de referencia mostrado en la pantalla de confirmación.
             * Puede venir como entrega entrante o como orden/entrega de salida,
             * según el tipo de proceso retornado por SAP EWM.
             */
            if (!oTask) {
                return "";
            }

            return String(
                oTask.EWMDelivery ||
                oTask.ReferenceDocument ||
                oTask.ReferenceDocumentNumber ||
                oTask.ReferenceSDDocument ||
                oTask.DeliveryDocument ||
                oTask.InboundDelivery ||
                oTask.InboundDeliveryDocument ||
                oTask.OutboundDelivery ||
                oTask.OutboundDeliveryOrder ||
                oTask.OutboundDeliveryDocument ||
                oTask.DocumentNumber ||
                oTask.Delivery ||
                ""
            ).trim();
        },

        _normalizeTaskFromOData: function (oTask) {
            return {
                raw: oTask,

                odataETag: oTask["@odata.etag"] || oTask.ETag || "",

                warehouse: oTask.EWMWarehouse || "",
                task: oTask.WarehouseTask || "",
                taskItem: oTask.WarehouseTaskItem !== undefined && oTask.WarehouseTaskItem !== null
                    ? String(oTask.WarehouseTaskItem)
                    : "0",
                warehouseOrder: oTask.WarehouseOrder || "",
                document: this._resolveReferenceDocumentFromTask(oTask),
                referenceDocument: this._resolveReferenceDocumentFromTask(oTask),
                warehouseProcessType: oTask.WarehouseProcessType || "",
                warehouseProcessCategory: oTask.WarehouseProcessCategory || "",

                product: oTask.ProductName || "",
                productToSend: oTask.ProductName || "",
                productName: oTask.ProductDescription || oTask.MaterialName || "",
                productDisplay: this._buildProductDisplay(
                    oTask.ProductName || "",
                    oTask.ProductDescription || oTask.MaterialName || ""
                ),
                eanCode: oTask.ProductStandardID || oTask.eanCode || oTask.EAN || oTask.EanCode || "",

                batch: oTask.Batch || "",

                quantity: oTask.TargetQuantityInAltvUnit !== undefined && oTask.TargetQuantityInAltvUnit !== null
                    ? String(oTask.TargetQuantityInAltvUnit)
                    : "",
                unit: oTask.AlternativeUnit || "",

                location: oTask.SourceStorageBin || "",
                sourceStorage: oTask.SourceStorageBin || "",
                sourceStorageType: oTask.SourceStorageType || "",
                sourceStorageSection: oTask.SourceStorageSection || "",

                destinationStorage: oTask.DestinationStorageBin || "",
                destinationStorageType: oTask.DestinationStorageType || "",
                destinationStorageSection: oTask.DestinationStorageSection || "",

                storageType: ""
            };
        },

        /* =========================================================== */
        /* Consulta Stock BIN to BIN                                   */
        /* =========================================================== */

        onConsultarStockBinToBin: async function () {
            /*
             * Handler exclusivo del botón Consultar cuando está activo
             * Crear tarea BIN to BIN.
             *
             * Este botón debe consumir GetStockList, no GetTasks.
             */
            return this.onSearchStock();
        },

        onSearchStock: async function () {
            var oView = this.getView();
            var oFiltersModel = oView.getModel("filters");
            var oFilters = oFiltersModel.getData();
            var oAppModel = oView.getModel("app");
            var oData;
            var aStock;

            try {
                oAppModel.setProperty("/busy", true);

                /*
                 * Consultar Stock debe consumir GetStockList.
                 *
                 * Para consultar stock NO se bloquea si el material no está resuelto,
                 * porque el servicio permite ProductName: "".
                 *
                 * Para CREAR tarea sí se valida que almacén, material, ubicación,
                 * cantidad y ubicación destino estén diligenciados.
                 */
                if (!String(oFilters.storageLocation || "").trim()) {
                    MessageBox.warning("Debe ingresar el almacén para consultar stock.");
                    return;
                }

                if (!String(oFilters.location || "").trim()) {
                    MessageBox.warning("Debe ingresar la ubicación origen para consultar stock.");
                    return;
                }

                oFiltersModel.setProperty("/location", this._normalizeStorageBin(oFilters.location));
                oFilters = oFiltersModel.getData();

                /*
                 * Si el usuario digitó/escaneó material o EAN, intentamos resolverlo.
                 * Si falla, igualmente se consulta stock con ProductName vacío,
                 * para no impedir la llamada al servicio GetStockList.
                 */
                if (String(oFilters.productInputCode || oFilters.product || "").trim()) {
                    try {
                        await this.onValidateProduct();
                    } catch (oValidationError) {
                        console.warn("No fue posible resolver material para stock. Se consulta con ProductName vacío.", oValidationError);
                        oFiltersModel.setProperty("/product", "");
                    }
                }

                oFilters = oFiltersModel.getData();

                console.log("Consultando GetStockList con payload:", this._buildGetStockPayload(oFilters));

                oData = await this._requestStockListService(
                    "POST",
                    "ZC_EWM_TASKTOCONFIRM/com.sap.gateway.srvd_a2x.zc_ewm_tasktoconfirm.v0001.GetStockList",
                    {
                        "sap-language": "es"
                    },
                    this._buildGetStockPayload(oFilters)
                );

                aStock = this._normalizeStockListFromOData(oData, oFilters);

                oAppModel.setProperty("/stockList", aStock);
                oAppModel.setProperty("/stockCount", aStock.length);
                oAppModel.setProperty("/totalStockAvailable", this._calculateTotalStock(aStock));
                oAppModel.setProperty("/stockUnit", aStock.length ? (aStock[0].unit || "") : "");
                oAppModel.setProperty("/stockAlreadyConsulted", true);
                oAppModel.setProperty("/stockCriteriaKey", this._buildStockCriteriaKey(oFilters));

                MessageToast.show(
                    aStock.length > 0
                        ? "Stock consultado correctamente."
                        : "No se encontró stock para los filtros ingresados."
                );
            } catch (oError) {
                MessageBox.error(this._extractErrorMessage(oError, "Ocurrió un error consultando el stock."));
            } finally {
                oAppModel.setProperty("/busy", false);
            }
        },

        _buildGetStockPayload: function (oFilters) {
            /*
             * Payload exacto del servicio Consultar Stock:
             *
             * {
             *   "EWMWarehouse": "1000",
             *   "Location": "4MERC-1C-A4-P4",
             *   "ProductName": "",
             *   "Batch": ""
             * }
             *
             * ProductName:
             * - Se envía vacío si el material no fue resuelto.
             * - Se envía con el código de material si ya fue resuelto.
             * - Nunca se envía con el EAN.
             */
            return {
                EWMWarehouse: String(oFilters.storageLocation || "").trim(),
                Location: this._normalizeStorageBin(oFilters.location),
                ProductName: String(oFilters.product || "").trim(),
                Batch: String(oFilters.batch || "").trim()
            };
        },

        _buildStockCriteriaKey: function (oFilters) {
            return [
                String((oFilters && oFilters.storageLocation) || "").trim(),
                this._normalizeStorageBin((oFilters && oFilters.location) || ""),
                String((oFilters && oFilters.product) || "").trim(),
                String((oFilters && oFilters.batch) || "").trim()
            ].join("|");
        },

        _normalizeStockListFromOData: function (oData, oFilters) {
            var aValue = [];
            var sFilterLocation = String((oFilters && oFilters.location) || "").trim();

            if (Array.isArray(oData)) {
                aValue = oData;
            } else if (oData && Array.isArray(oData.value)) {
                aValue = oData.value;
            } else if (oData && Array.isArray(oData.results)) {
                aValue = oData.results;
            } else if (oData && oData.d && Array.isArray(oData.d.results)) {
                aValue = oData.d.results;
            } else if (oData && Array.isArray(oData.GetStockList)) {
                aValue = oData.GetStockList;
            } else if (oData && oData.d && Array.isArray(oData.d.GetStockList)) {
                aValue = oData.d.GetStockList;
            } else if (oData && typeof oData === "object" && !oData.error) {
                aValue = [oData];
            }

            return aValue
                .filter(function (oStock) {
                    return oStock && typeof oStock === "object";
                })
                .map(function (oStock) {
                    var sLocation = String(
                        oStock.Location ||
                        oStock.location ||
                        oStock.StorageBin ||
                        oStock.SourceStorage ||
                        oStock.SourceStorageBin ||
                        sFilterLocation ||
                        ""
                    ).trim();

                    return {
                        raw: oStock,

                        warehouse: oStock.EWMWarehouse || oStock.ewmWarehouse || "",
                        EWMWarehouse: oStock.EWMWarehouse || oStock.ewmWarehouse || "",

                        /*
                         * Location es la ubicación devuelta por el servicio.
                         * Se expone en varias propiedades para evitar problemas de binding.
                         */
                        location: sLocation,
                        Location: sLocation,
                        displayLocation: sLocation,

                        product: oStock.ProductName || oStock.productName || "",
                        ProductName: oStock.ProductName || oStock.productName || "",

                        batch: oStock.Batch || oStock.batch || "",
                        Batch: oStock.Batch || oStock.batch || "",

                        quantity: oStock.Quantity !== undefined && oStock.Quantity !== null
                            ? String(oStock.Quantity)
                            : "0",
                        Quantity: oStock.Quantity !== undefined && oStock.Quantity !== null
                            ? String(oStock.Quantity)
                            : "0",

                        unit: oStock.Unit || oStock.unit || "",
                        Unit: oStock.Unit || oStock.unit || "",

                        expirationDate: oStock.ExpirationDate || oStock.expirationDate || "",
                        ExpirationDate: oStock.ExpirationDate || oStock.expirationDate || "",

                        receiptDateTime: oStock.ReceiptDateTime || oStock.receiptDateTime || "",
                        ReceiptDateTime: oStock.ReceiptDateTime || oStock.receiptDateTime || ""
                    };
                });
        },

        _calculateTotalStock: function (aStock) {
            return (aStock || []).reduce(function (nTotal, oItem) {
                return nTotal + Number(String(oItem.quantity || "0").replace(",", ".")) || nTotal;
            }, 0);
        },

        /* =========================================================== */
        /* Crear tarea BIN to BIN                                      */
        /* =========================================================== */

        onOpenCreateBinToBinTaskConfirmation: async function () {
            var oValidation = await this._validateCreateTaskBinToBin();

            if (!oValidation.valid) {
                MessageBox.warning(oValidation.message, {
                    title: "Validación pendiente"
                });
                return;
            }

            var oPayload = oValidation.payload;
            var sUnit = this.getView().getModel("app").getProperty("/stockUnit") || "";

            MessageBox.confirm(
                "¿Desea crear la tarea BIN to BIN con la siguiente información?\n\n" +
                "Almacén: " + oPayload.EWMWarehouse + "\n" +
                "Material: " + (this.getView().getModel("filters").getProperty("/productDisplay") || oPayload.ProductName) + "\n" +
                "Lote: " + (oPayload.Batch || "Sin lote") + "\n" +
                "Ubicación origen: " + oPayload.SourceStorage + "\n" +
                "Ubicación destino: " + oPayload.DestinationStorage + "\n" +
                "Cantidad: " + oPayload.Quantity + (sUnit ? " " + sUnit : ""),
                {
                    title: "Confirmar creación de tarea",
                    actions: [MessageBox.Action.OK, MessageBox.Action.CANCEL],
                    emphasizedAction: MessageBox.Action.OK,
                    onClose: function (sAction) {
                        if (sAction === MessageBox.Action.OK) {
                            this._createBinToBinTask(oPayload);
                        }
                    }.bind(this)
                }
            );
        },

        _validateCreateTaskBinToBin: async function () {
            var oView = this.getView();
            var oFiltersModel = oView.getModel("filters");
            var oAppModel = oView.getModel("app");
            var oFilters = oFiltersModel.getData();
            var aMissingFields = [];
            var nQuantity;
            var nAvailable;
            var oProductValidation;
            var sCurrentStockCriteriaKey;
            var sLastStockCriteriaKey;
            var bNeedsStockConsult;

            /*
             * Se permite presionar Confirmar sin haber consultado inventario manualmente.
             * Si el stock no existe en memoria o corresponde a otros filtros,
             * se consulta automáticamente por debajo antes de crear la tarea.
             */
            if (!String(oFilters.storageLocation || "").trim()) {
                aMissingFields.push("Almacén");
            }

            if (!String(oFilters.productInputCode || oFilters.product || "").trim()) {
                aMissingFields.push("Material o código EAN");
            }

            if (!String(oFilters.location || "").trim()) {
                aMissingFields.push("Ubicación origen");
            }

            if (!String(oFilters.binToBinQuantity || "").trim()) {
                aMissingFields.push("Cantidad");
            }

            if (!String(oFilters.destinationLocation || "").trim()) {
                aMissingFields.push("Ubicación destino");
            }

            if (aMissingFields.length > 0) {
                return {
                    valid: false,
                    message:
                        "Faltan datos obligatorios para crear la tarea BIN to BIN:\n\n" +
                        aMissingFields.map(function (sField) {
                            return "• " + sField;
                        }).join("\n")
                };
            }

            /*
             * Normaliza las ubicaciones a mayúscula desde el modelo para que
             * la consulta automática y el payload final usen el mismo valor.
             */
            oFiltersModel.setProperty("/location", this._normalizeStorageBin(oFilters.location));
            oFiltersModel.setProperty("/destinationLocation", this._normalizeStorageBin(oFilters.destinationLocation));
            oFilters = oFiltersModel.getData();

            nQuantity = this._parseNumber(oFilters.binToBinQuantity);

            if (isNaN(nQuantity) || nQuantity <= 0) {
                return {
                    valid: false,
                    message: "La cantidad debe ser mayor a cero."
                };
            }

            /*
             * Primero se resuelve el código ingresado. Si el usuario digitó EAN
             * y no salió del campo, aquí se obtiene el material real para ProductName.
             */
            oProductValidation = await this.onValidateProduct();

            if (!oProductValidation.valid || !oFiltersModel.getProperty("/product")) {
                return {
                    valid: false,
                    message: "El material no es válido o no pudo ser resuelto. Valide el código EAN/material antes de crear la tarea."
                };
            }

            oFilters = oFiltersModel.getData();
            oFiltersModel.setProperty("/location", this._normalizeStorageBin(oFilters.location));
            oFiltersModel.setProperty("/destinationLocation", this._normalizeStorageBin(oFilters.destinationLocation));
            oFilters = oFiltersModel.getData();

            sCurrentStockCriteriaKey = this._buildStockCriteriaKey(oFilters);
            sLastStockCriteriaKey = String(oAppModel.getProperty("/stockCriteriaKey") || "");
            bNeedsStockConsult = !oAppModel.getProperty("/stockAlreadyConsulted") ||
                sCurrentStockCriteriaKey !== sLastStockCriteriaKey;

            if (bNeedsStockConsult) {
                MessageToast.show("Consultando inventario disponible...");
                await this.onSearchStock();
                oFilters = oFiltersModel.getData();
                sCurrentStockCriteriaKey = this._buildStockCriteriaKey(oFilters);
                sLastStockCriteriaKey = String(oAppModel.getProperty("/stockCriteriaKey") || "");
            }

            if (!oAppModel.getProperty("/stockAlreadyConsulted") || sCurrentStockCriteriaKey !== sLastStockCriteriaKey) {
                return {
                    valid: false,
                    message: "No fue posible consultar el inventario automáticamente. Revise los filtros e intente confirmar nuevamente."
                };
            }

            if ((oAppModel.getProperty("/stockList") || []).length <= 0) {
                return {
                    valid: false,
                    message: "No existe stock disponible para crear la tarea."
                };
            }

            nAvailable = this._parseNumber(oAppModel.getProperty("/totalStockAvailable"));

            if (nQuantity > nAvailable) {
                return {
                    valid: false,
                    message: "La cantidad ingresada supera la cantidad disponible en stock.\n\nDisponible: " +
                        nAvailable + " " + (oAppModel.getProperty("/stockUnit") || "")
                };
            }

            oFilters = oFiltersModel.getData();

            return {
                valid: true,
                payload: this._buildCreateTaskPayload(oFilters)
            };
        },

        _buildCreateTaskPayload: function (oFilters) {
            return {
                EWMWarehouse: String(oFilters.storageLocation || "").trim(),
                ProductName: String(oFilters.product || this._extractProductCodeFromDisplay(oFilters.productInputCode) || "").trim(),
                Batch: String(oFilters.batch || "").trim(),
                Quantity: String(oFilters.binToBinQuantity || "").trim(),
                SourceStorage: this._normalizeStorageBin(oFilters.location),
                DestinationStorage: this._normalizeStorageBin(oFilters.destinationLocation)
            };
        },

        _createBinToBinTask: async function (oPayload) {
            var oAppModel = this.getView().getModel("app");
            var oResponse;
            var oTask;

            try {
                oAppModel.setProperty("/busy", true);

                oResponse = await this._requestBinToBinCreateTaskService(
                    "POST",
                    "ZC_EWM_TASKTOCONFIRM/com.sap.gateway.srvd_a2x.zc_ewm_tasktoconfirm.v0001.CreateTask",
                    {
                        "sap-language": "es"
                    },
                    oPayload
                );

                oTask = this._extractSingleObject(oResponse);

                MessageBox.success(
                    "Tarea creada correctamente.\n\n" +
                    "Almacén: " + (oTask.EWMWarehouse || oPayload.EWMWarehouse || "") + "\n" +
                    "Tarea: " + (oTask.WarehouseTask || "") + "\n" +
                    "Item: " + (
                        oTask.WarehouseTaskItem !== undefined && oTask.WarehouseTaskItem !== null
                            ? oTask.WarehouseTaskItem
                            : "0"
                    )
                );

                /*
                 * Se refresca stock para que la pantalla quede actualizada.
                 */
                await this.onSearchStock();
            } catch (oError) {
                MessageBox.error(this._extractErrorMessage(oError, "Ocurrió un error creando la tarea BIN to BIN."));
            } finally {
                oAppModel.setProperty("/busy", false);
            }
        },

        _extractSingleObject: function (oData) {
            if (!oData) {
                return {};
            }

            if (Array.isArray(oData)) {
                return oData[0] || {};
            }

            if (Array.isArray(oData.value)) {
                return oData.value[0] || {};
            }

            if (Array.isArray(oData.results)) {
                return oData.results[0] || {};
            }

            if (oData.d && Array.isArray(oData.d.results)) {
                return oData.d.results[0] || {};
            }

            if (oData.d && typeof oData.d === "object") {
                return oData.d;
            }

            return oData;
        },

        /* =========================================================== */
        /* Selección de tareas                                         */
        /* =========================================================== */

        onTaskSelect: function () {
            this._updateMultiSelection(this.byId("taskTable"));
        },

        onSelectAllTasks: function () {
            var oTable = this.byId("taskTable");

            if (!oTable) {
                return;
            }

            oTable.getItems().forEach(function (oItem) {
                oTable.setSelectedItem(oItem, true);
            });

            this._updateMultiSelection(oTable);
        },

        onClearSelection: function () {
            var oAppModel = this.getView().getModel("app");

            this._clearTableSelection();
            oAppModel.setProperty("/selectedTasks", []);
            oAppModel.setProperty("/selectedCount", 0);
        },

        _updateMultiSelection: function (oTable) {
            var oAppModel = this.getView().getModel("app");
            var aSelectedTasks = [];

            if (!oTable) {
                return;
            }

            oTable.getSelectedItems().forEach(function (oItem) {
                var oContext = oItem.getBindingContext("app");

                if (oContext) {
                    aSelectedTasks.push(oContext.getObject());
                }
            });

            oAppModel.setProperty("/selectedTasks", aSelectedTasks);
            oAppModel.setProperty("/selectedCount", aSelectedTasks.length);
        },

        _clearTableSelection: function () {
            var oTable = this.byId("taskTable");

            if (oTable) {
                oTable.removeSelections(true);
            }
        },

        /* =========================================================== */
        /* Diálogo continuar                                           */
        /* =========================================================== */

        onOpenContinueDialog: function () {
            var oAppModel = this.getView().getModel("app");

            if (oAppModel.getProperty("/selectedCount") <= 0) {
                MessageToast.show("Debe seleccionar al menos una tarea.");
                return;
            }

            this.byId("continueDialog").open();
        },

        onCloseContinueDialog: function () {
            this._closeContinueDialog();
        },

        _closeContinueDialog: function () {
            var oDialog = this.byId("continueDialog");

            if (oDialog) {
                oDialog.close();
            }
        },

        onConfirmContinueDialog: async function () {
            this._closeContinueDialog();
            await this._runContinueFlow();
        },

        _runContinueFlow: async function () {
            var oAppModel = this.getView().getModel("app");
            var aSelectedTasks = oAppModel.getProperty("/selectedTasks") || [];
            var aConfirmItems = [];
            var i;
            var oTask;
            var oLocationResponse;
            var oConfirmItem;

            if (!aSelectedTasks.length) {
                MessageToast.show("Debe seleccionar al menos una tarea.");
                return;
            }

            try {
                oAppModel.setProperty("/busy", true);

                for (i = 0; i < aSelectedTasks.length; i++) {
                    oTask = aSelectedTasks[i];

                    if (!String(oTask.sourceStorageType || "").trim()) {
                        throw {
                            message:
                                "La tarea " +
                                (oTask.task || "") +
                                ", ítem " +
                                this._formatTaskItemForGetLocation(oTask.taskItem) +
                                " no trae SourceStorageType. No es posible consultar GetLocation."
                        };
                    }

                    if (!String(oTask.destinationStorageType || "").trim()) {
                        throw {
                            message:
                                "La tarea " +
                                (oTask.task || "") +
                                ", ítem " +
                                this._formatTaskItemForGetLocation(oTask.taskItem) +
                                " no trae DestinationStorageType. No es posible consultar GetLocation."
                        };
                    }

                    oLocationResponse = await this._requestTaskService(
                        "POST",
                        "ZC_EWM_TASKTOCONFIRM/com.sap.gateway.srvd_a2x.zc_ewm_tasktoconfirm.v0001.GetLocation",
                        {
                            "sap-language": "ES"
                        },
                        this._buildGetLocationPayload(oTask)
                    );

                    oConfirmItem = this._buildConfirmItem(oTask, oLocationResponse);
                    aConfirmItems.push(oConfirmItem);
                }

                oAppModel.setProperty("/confirmItems", aConfirmItems);
                oAppModel.setProperty("/confirmIndex", 0);
                oAppModel.setProperty("/confirmTotal", aConfirmItems.length);
                oAppModel.setProperty("/confirmCurrent", aConfirmItems[0] || {});
                oAppModel.setProperty("/allConfirmed", false);
                oAppModel.setProperty("/processingConfirm", false);
                oAppModel.setProperty("/currentScreen", "confirm");

                this._syncFlowTabBar("confirm");
            } catch (oError) {
                MessageBox.error(this._extractErrorMessage(oError, "Ocurrió un error preparando la confirmación."));
            } finally {
                oAppModel.setProperty("/busy", false);
            }
        },

        _buildGetLocationPayload: function (oTask) {
            /*
             * IMPORTANTE:
             * Este payload pertenece al flujo anterior de envío/continuar.
             * No se debe modificar por el flujo BIN to BIN.
             *
             * Servicio:
             * ZC_EWM_TASKTOCONFIRM/com.sap.gateway.srvd_a2x.zc_ewm_tasktoconfirm.v0001.GetLocation
             */
            return {
                EWMWarehouse: String(oTask.warehouse || ""),
                SourceStorageType: String(oTask.sourceStorageType || ""),
                DestinationStorageType: String(oTask.destinationStorageType || ""),
                WarehouseProcessType: String(oTask.warehouseProcessType || ""),
                WarehouseTask: String(oTask.task || ""),
                WarehouseTaskItem: this._formatTaskItemForGetLocation(oTask.taskItem)
            };
        },

        _formatTaskItemForGetLocation: function (vTaskItem) {
            var sTaskItem;

            if (vTaskItem === undefined || vTaskItem === null || vTaskItem === "") {
                return "0000";
            }

            sTaskItem = String(vTaskItem).trim();

            /*
             * El servicio GetLocation venía recibiendo WarehouseTaskItem como 0000.
             * Si llega "0", se convierte a "0000".
             */
            if (/^\d+$/.test(sTaskItem)) {
                return sTaskItem.padStart(4, "0");
            }

            return sTaskItem;
        },

        _buildConfirmItem: function (oTask, oLocationResponse) {
            var oLocationData = this._extractLocationPayload(oLocationResponse);
            var sWarehouseProcessType = String(oTask.warehouseProcessType || "").toUpperCase();
            var sQuantity = this._normalizeQuantityForModel(oTask.quantity);
            var sDestination = this._extractDestinationValue(oLocationData);

            return {
                odataETag: oTask.odataETag || oTask.ETag || "",

                warehouse: oTask.warehouse || "",
                task: oTask.task || "",
                taskItem: oTask.taskItem !== undefined && oTask.taskItem !== null
                    ? String(oTask.taskItem)
                    : "0",
                warehouseOrder: oTask.warehouseOrder || "",

                document: oTask.document || "",
                referenceDocument: oTask.referenceDocument || oTask.document || "",
                warehouseProcessType: sWarehouseProcessType,

                product: oTask.product || "",
                productToSend: oTask.productToSend || oTask.product || "",
                productName: oTask.productName || "",
                productDisplay: oTask.productDisplay || this._buildProductDisplay(oTask.product || "", oTask.productName || ""),
                eanCode: oTask.eanCode || "",

                /*
                 * Confirmación solicitada:
                 * El material a enviar sigue siendo ProductName/productToSend.
                 * El usuario debe escanear/digitar el EAN para confirmar.
                 */
                confirmEanCode: "",

                /*
                 * Se conserva por compatibilidad con vistas/cache anteriores
                 * que aún apunten a confirmMaterial.
                 */
                confirmMaterial: "",

                batch: oTask.batch || "",

                quantity: sQuantity,
                originalQuantity: sQuantity,
                confirmQuantity: sQuantity,
                quantityEditable: sWarehouseProcessType === "S210",

                unit: oTask.unit || "",
                location: oTask.location || "",
                sourceStorage: oTask.sourceStorage || oTask.location || "",

                destinationStorage: sDestination,
                destinationFinal: "",

                differentDestination: false,

                sourceStorageType: oTask.sourceStorageType || oTask.SourceStorageType || "",
                destinationStorageType: oTask.destinationStorageType || oTask.DestinationStorageType || "",

                confirmed: false
            };
        },

        _extractLocationPayload: function (oResponse) {
            if (!oResponse) {
                return {};
            }

            if (Array.isArray(oResponse)) {
                return oResponse[0] || {};
            }

            if (Array.isArray(oResponse.value)) {
                return oResponse.value[0] || {};
            }

            if (Array.isArray(oResponse.data)) {
                return oResponse.data[0] || {};
            }

            if (oResponse.d && Array.isArray(oResponse.d.results)) {
                return oResponse.d.results[0] || {};
            }

            if (oResponse.d && typeof oResponse.d === "object") {
                return oResponse.d;
            }

            return oResponse;
        },

        _extractDestinationValue: function (oLocationData) {
            if (!oLocationData) {
                return "";
            }

            return String(
                oLocationData.location ||
                oLocationData.Location ||
                oLocationData.destinationStorage ||
                oLocationData.DestinationStorage ||
                oLocationData.DestinationStorageBin ||
                oLocationData.StorageBin ||
                ""
            );
        },

        /* =========================================================== */
        /* Confirmación de tarea                                       */
        /* =========================================================== */

        onConfirmEanCodeLiveChange: function (oEvent) {
            var sValue = oEvent.getParameter("value");
            var oAppModel = this.getView().getModel("app");
            var iIndex = oAppModel.getProperty("/confirmIndex");
            var aItems = oAppModel.getProperty("/confirmItems") || [];

            oAppModel.setProperty("/confirmCurrent/confirmEanCode", sValue);

            /*
             * Compatibilidad:
             * Si una vista en caché todavía está enlazada a confirmMaterial,
             * mantenemos ambos valores sincronizados.
             */
            oAppModel.setProperty("/confirmCurrent/confirmMaterial", sValue);

            if (aItems[iIndex]) {
                aItems[iIndex].confirmEanCode = sValue;
                aItems[iIndex].confirmMaterial = sValue;
                oAppModel.setProperty("/confirmItems", aItems);
            }
        },

        onConfirmMaterialLiveChange: function (oEvent) {
            /*
             * Alias para no romper una vista anterior que todavía invoque
             * onConfirmMaterialLiveChange. La validación real ahora es por EAN.
             */
            return this.onConfirmEanCodeLiveChange(oEvent);
        },

        onConfirmQuantityLiveChange: function (oEvent) {
            var sValue = oEvent.getParameter("value");
            var oAppModel = this.getView().getModel("app");
            var iIndex = oAppModel.getProperty("/confirmIndex");
            var aItems = oAppModel.getProperty("/confirmItems") || [];

            oAppModel.setProperty("/confirmCurrent/confirmQuantity", sValue);

            if (aItems[iIndex]) {
                aItems[iIndex].confirmQuantity = sValue;
                oAppModel.setProperty("/confirmItems", aItems);
            }
        },

        onDestinationFinalLiveChange: function (oEvent) {
            var sValue = oEvent.getParameter("value");
            var oAppModel = this.getView().getModel("app");
            var iIndex = oAppModel.getProperty("/confirmIndex");
            var aItems = oAppModel.getProperty("/confirmItems") || [];

            oAppModel.setProperty("/confirmCurrent/destinationFinal", sValue);

            if (aItems[iIndex]) {
                aItems[iIndex].destinationFinal = sValue;
                oAppModel.setProperty("/confirmItems", aItems);
            }
        },

        onDifferentDestinationSelect: function (oEvent) {
            var bSelected = oEvent.getParameter("selected");
            var oAppModel = this.getView().getModel("app");
            var iIndex = oAppModel.getProperty("/confirmIndex");
            var aItems = oAppModel.getProperty("/confirmItems") || [];

            oAppModel.setProperty("/confirmCurrent/differentDestination", bSelected);

            if (aItems[iIndex]) {
                aItems[iIndex].differentDestination = bSelected;
                oAppModel.setProperty("/confirmItems", aItems);
            }
        },

        _openConfirmBusyDialog: function () {
            var oBusyDialog = this.byId("confirmBusyDialog");

            if (oBusyDialog) {
                oBusyDialog.open();
            }
        },

        _closeConfirmBusyDialog: function () {
            var oBusyDialog = this.byId("confirmBusyDialog");

            if (oBusyDialog) {
                oBusyDialog.close();
            }
        },

        onConfirmCurrentTask: async function () {
            var oAppModel = this.getView().getModel("app");
            var aConfirmItems = oAppModel.getProperty("/confirmItems") || [];
            var iConfirmIndex = oAppModel.getProperty("/confirmIndex");
            var oCurrentItem = oAppModel.getProperty("/confirmCurrent");
            var sQuantityToSend;
            var oDestinationValidation;
            var oEanValidation;

            if (oAppModel.getProperty("/allConfirmed")) {
                return;
            }

            if (oAppModel.getProperty("/processingConfirm")) {
                MessageToast.show("Ya hay una confirmación en proceso. Por favor espere.");
                return;
            }

            if (!oCurrentItem || !oCurrentItem.task) {
                MessageBox.warning("No hay una tarea activa para confirmar.");
                return;
            }

            if (oCurrentItem.confirmed) {
                MessageToast.show("La tarea actual ya fue confirmada.");
                return;
            }

            /*
             * Validación de confirmación:
             * El usuario confirma escaneando/digitando el EAN.
             * El material a enviar se mantiene como código de material.
             */
            oEanValidation = this._validateConfirmEanCode(oCurrentItem);

            if (!oEanValidation.valid) {
                MessageBox.error(oEanValidation.message);
                return;
            }

            oDestinationValidation = this._validateDestinationBeforeConfirm(oCurrentItem);

            if (!oDestinationValidation.valid) {
                MessageBox.warning(oDestinationValidation.message);
                return;
            }

            sQuantityToSend = this._resolveQuantityToSend(oCurrentItem);

            if (!sQuantityToSend) {
                MessageBox.warning("Debe ingresar una cantidad válida para confirmar la tarea.");
                return;
            }

            try {
                oAppModel.setProperty("/processingConfirm", true);
                this._openConfirmBusyDialog();

                await this._requestTaskService(
                    "POST",
                    "ZC_EWM_TASKTOCONFIRM/com.sap.gateway.srvd_a2x.zc_ewm_tasktoconfirm.v0001.ConfirmTask",
                    {
                        "sap-language": "ES"
                    },
                    this._buildConfirmTaskPayload(oCurrentItem, sQuantityToSend)
                );

                aConfirmItems[iConfirmIndex].confirmed = true;
                aConfirmItems[iConfirmIndex].confirmQuantity = sQuantityToSend;
                aConfirmItems[iConfirmIndex].quantity = sQuantityToSend;
                aConfirmItems[iConfirmIndex].destinationFinal = oCurrentItem.destinationFinal || "";
                aConfirmItems[iConfirmIndex].differentDestination = !!oCurrentItem.differentDestination;
                aConfirmItems[iConfirmIndex].confirmEanCode = oCurrentItem.confirmEanCode || oCurrentItem.confirmMaterial || "";
                aConfirmItems[iConfirmIndex].confirmMaterial = oCurrentItem.confirmMaterial || oCurrentItem.confirmEanCode || "";

                oAppModel.setProperty("/confirmItems", aConfirmItems);
                oAppModel.setProperty("/allConfirmed", this._areAllConfirmItemsConfirmed(aConfirmItems));

                if (oAppModel.getProperty("/allConfirmed")) {
                    oAppModel.setProperty("/confirmCurrent", aConfirmItems[iConfirmIndex]);
                    MessageBox.success("Todas las tareas fueron confirmadas correctamente.");
                    return;
                }

                this._moveToNextPendingOrNextItem(aConfirmItems, iConfirmIndex);

            } catch (oError) {
                MessageBox.error(this._extractErrorMessage(oError, "Ocurrió un error al confirmar la tarea actual."));
            } finally {
                this._closeConfirmBusyDialog();
                oAppModel.setProperty("/processingConfirm", false);
            }
        },

        _validateConfirmMaterial: function (oCurrentItem) {
            /*
             * Compatibilidad con llamadas anteriores.
             * La regla funcional actual ya no valida contra material, valida contra EAN.
             */
            return this._validateConfirmEanCode(oCurrentItem);
        },

        _validateConfirmEanCode: function (oCurrentItem) {
            var sTypedEan = this._normalizeEanCode(
                oCurrentItem.confirmEanCode || oCurrentItem.confirmMaterial
            );
            var sExpectedEan = this._normalizeEanCode(oCurrentItem.eanCode);
            var sMaterial = String(
                oCurrentItem.productToSend ||
                oCurrentItem.product ||
                ""
            ).trim();
            var sMaterialDisplay = String(
                oCurrentItem.productDisplay ||
                sMaterial ||
                ""
            ).trim();

            if (!sTypedEan) {
                return {
                    valid: false,
                    message: "Debe ingresar o escanear el código EAN antes de confirmar la tarea."
                };
            }

            if (!sExpectedEan) {
                return {
                    valid: false,
                    message:
                        "La tarea actual no tiene código EAN asociado. No se permite confirmar usando el código de material.\n\n" +
                        "Material a enviar: " + sMaterialDisplay
                };
            }

            if (sTypedEan !== sExpectedEan) {
                return {
                    valid: false,
                    message:
                        "El código EAN confirmado no coincide con el EAN esperado para el material.\n\n" +
                        "Material a enviar: " + sMaterialDisplay + "\n" +
                        "EAN esperado: " + sExpectedEan + "\n" +
                        "EAN ingresado: " + (oCurrentItem.confirmEanCode || oCurrentItem.confirmMaterial || "")
                };
            }

            return { valid: true };
        },

        _buildConfirmTaskPayload: function (oItem, sQuantityToSend) {
            var nQuantity = Number(String(sQuantityToSend || "").replace(",", "."));
            var sETag = String(oItem.odataETag || "").trim();
            var sUnit = String(oItem.unit || "").trim();
            var sSourceStorageType = String(oItem.sourceStorageType || oItem.SourceStorageType || "").trim();
            var sDestinationStorageType = String(oItem.destinationStorageType || oItem.DestinationStorageType || "").trim();
            var sWarehouseProcessType = String(oItem.warehouseProcessType || oItem.WarehouseProcessType || "").trim();

            if (!sUnit) {
                throw {
                    message: "La tarea no tiene unidad de medida para confirmar."
                };
            }

            if (!sSourceStorageType) {
                throw {
                    message: "La tarea no tiene SourceStorageType. No es posible confirmar."
                };
            }

            if (!sDestinationStorageType) {
                throw {
                    message: "La tarea no tiene DestinationStorageType. No es posible confirmar."
                };
            }

            if (!sWarehouseProcessType) {
                throw {
                    message: "La tarea no tiene WarehouseProcessType. No es posible confirmar."
                };
            }

            var oPayload = {
                EWMWarehouse: String(oItem.warehouse || ""),
                WarehouseTask: String(oItem.task || ""),
                WarehouseTaskItem: this._formatTaskItemForConfirm(oItem.taskItem),
                WarehouseOrder: String(oItem.warehouseOrder || ""),

                /*
                 * Obligatorios para ConfirmTask.
                 */
                SourceStorageType: sSourceStorageType,
                DestinationStorageType: sDestinationStorageType,
                WarehouseProcessType: sWarehouseProcessType,

                ProductName: String(oItem.productToSend || oItem.product || ""),
                Batch: String(oItem.batch || ""),
                Quantity: isNaN(nQuantity) ? sQuantityToSend : nQuantity,
                Unit: sUnit,
                Location: String(oItem.destinationFinal || oItem.destinationStorage || "")
            };

            if (sETag) {
                oPayload.ETag = sETag;
            }

            console.log("Payload ConfirmTask:", oPayload);

            return oPayload;
        },

        _formatTaskItemForConfirm: function (vTaskItem) {
            var sTaskItem;

            if (vTaskItem === undefined || vTaskItem === null || vTaskItem === "") {
                return "0000";
            }

            sTaskItem = String(vTaskItem).trim();

            if (/^\d+$/.test(sTaskItem)) {
                return sTaskItem.padStart(4, "0");
            }

            return sTaskItem;
        },

        _moveToNextPendingOrNextItem: function (aConfirmItems, iConfirmIndex) {
            var oAppModel = this.getView().getModel("app");
            var iNextIndex;

            if (iConfirmIndex < aConfirmItems.length - 1) {
                iNextIndex = iConfirmIndex + 1;
                oAppModel.setProperty("/confirmIndex", iNextIndex);
                oAppModel.setProperty("/confirmCurrent", aConfirmItems[iNextIndex]);
                MessageToast.show("Tarea confirmada. Se cargó la siguiente.");
                return;
            }

            iNextIndex = this._findFirstPendingIndex(aConfirmItems);

            if (iNextIndex >= 0) {
                oAppModel.setProperty("/confirmIndex", iNextIndex);
                oAppModel.setProperty("/confirmCurrent", aConfirmItems[iNextIndex]);
                MessageToast.show("Tarea confirmada. Se cargó la siguiente pendiente.");
                return;
            }

            oAppModel.setProperty("/confirmCurrent", aConfirmItems[iConfirmIndex]);
            MessageBox.success("Todas las tareas fueron confirmadas correctamente.");
        },

        _findFirstPendingIndex: function (aItems) {
            var i;

            for (i = 0; i < (aItems || []).length; i++) {
                if (!aItems[i].confirmed) {
                    return i;
                }
            }

            return -1;
        },

        _validateDestinationBeforeConfirm: function (oCurrentItem) {
            var sDestinationService = this._normalizeText(oCurrentItem.destinationStorage);
            var sDestinationFinal = this._normalizeText(oCurrentItem.destinationFinal);

            if (!sDestinationService) {
                return {
                    valid: false,
                    message: "La tarea actual no tiene destino informado por el servicio."
                };
            }

            if (!sDestinationFinal) {
                return {
                    valid: false,
                    message: "Debe ingresar el destino final para confirmar la tarea."
                };
            }

            if (!oCurrentItem.differentDestination && sDestinationFinal !== sDestinationService) {
                return {
                    valid: false,
                    message:
                        "El destino final no coincide con el destino registrado por el servicio.\n\n" +
                        "Destino servicio: " + (oCurrentItem.destinationStorage || "") + "\n" +
                        "Destino ingresado: " + (oCurrentItem.destinationFinal || "") + "\n\n" +
                        "Si requiere confirmar con un destino diferente, marque la opción Destino diferente."
                };
            }

            return { valid: true };
        },

        _resolveQuantityToSend: function (oCurrentItem) {
            var sQuantity = String(oCurrentItem.confirmQuantity || "").trim();
            var nQuantity = Number(sQuantity.replace(",", "."));

            if (!sQuantity || isNaN(nQuantity) || nQuantity <= 0) {
                return "";
            }

            return sQuantity;
        },

        _areAllConfirmItemsConfirmed: function (aItems) {
            return (aItems || []).length > 0 && (aItems || []).every(function (oItem) {
                return !!oItem.confirmed;
            });
        },

        onBackFromConfirm: function () {
            var oAppModel = this.getView().getModel("app");

            oAppModel.setProperty("/currentScreen", "main");
            this._syncFlowTabBar("main");
        },

        onCancelConfirmFlow: function () {
            var oAppModel = this.getView().getModel("app");

            MessageBox.confirm("¿Desea cancelar la confirmación y volver a la pantalla inicial?", {
                title: "Cancelar confirmación",
                actions: [MessageBox.Action.OK, MessageBox.Action.CANCEL],
                emphasizedAction: MessageBox.Action.OK,
                onClose: function (sAction) {
                    if (sAction === MessageBox.Action.OK) {
                        oAppModel.setProperty("/confirmItems", []);
                        oAppModel.setProperty("/confirmIndex", 0);
                        oAppModel.setProperty("/confirmTotal", 0);
                        oAppModel.setProperty("/confirmCurrent", {});
                        oAppModel.setProperty("/allConfirmed", false);
                        oAppModel.setProperty("/processingConfirm", false);
                        oAppModel.setProperty("/currentScreen", "main");
                        this._syncFlowTabBar("main");
                    }
                }.bind(this)
            });
        },

        onFinalizeFlow: function () {
            var oAppModel = this.getView().getModel("app");

            oAppModel.setProperty("/confirmItems", []);
            oAppModel.setProperty("/confirmIndex", 0);
            oAppModel.setProperty("/confirmTotal", 0);
            oAppModel.setProperty("/confirmCurrent", {});
            oAppModel.setProperty("/allConfirmed", false);
            oAppModel.setProperty("/processingConfirm", false);
            oAppModel.setProperty("/selectedTasks", []);
            oAppModel.setProperty("/selectedCount", 0);
            oAppModel.setProperty("/currentScreen", "main");

            this._clearTableSelection();
            this._syncFlowTabBar("main");
        },

        /* =========================================================== */
        /* Utilidades numéricas/texto                                  */
        /* =========================================================== */

        _normalizeQuantityForModel: function (vQuantity) {
            if (vQuantity === undefined || vQuantity === null || vQuantity === "") {
                return "";
            }

            return String(vQuantity);
        },

        _parseNumber: function (vValue) {
            return Number(String(vValue || "0").replace(",", "."));
        },

        _normalizeText: function (sValue) {
            return String(sValue || "").trim().toUpperCase();
        },

        _normalizeStorageBin: function (sValue) {
            return String(sValue || "").trim().toUpperCase();
        },

        _normalizeEanCode: function (sValue) {
            return String(sValue || "").trim().replace(/\s+/g, "").toUpperCase();
        },

        /* =========================================================== */
        /* Requests                                                     */
        /* =========================================================== */

        _requestStockListService: async function (sMethod, sPath, mQueryParams, oPayload) {
            /*
             * Servicio exclusivo para Consultar Stock BIN to BIN.
             * DataSource: stockListService
             * Acción: GetStockList
             */
            return this._requestByDataSource(
                "stockListService",
                sMethod,
                sPath,
                mQueryParams,
                oPayload
            );
        },

        _requestBinToBinCreateTaskService: async function (sMethod, sPath, mQueryParams, oPayload) {
            /*
             * Servicio exclusivo para Crear tarea BIN to BIN.
             * DataSource: binToBinCreateTaskService
             * Acción: CreateTask
             *
             * No reemplaza ni modifica el flujo anterior de ConfirmTask.
             */
            return this._requestByDataSource(
                "binToBinCreateTaskService",
                sMethod,
                sPath,
                mQueryParams,
                oPayload
            );
        },

        _requestTaskService: async function (sMethod, sPath, mQueryParams, oPayload) {
            return this._requestByDataSource(
                "taskConfirmationService",
                sMethod,
                sPath,
                mQueryParams,
                oPayload
            );
        },

        _requestByDataSource: async function (sDataSourceName, sMethod, sPath, mQueryParams, oPayload) {
            var oManifest = this.getOwnerComponent().getManifestObject();
            var oDataSources = oManifest.getEntry("/sap.app/dataSources") || {};
            var oDataSource = oDataSources[sDataSourceName];

            if (!oDataSource && sDataSourceName === "productService") {
                oDataSource = oDataSources.productApiService;
            }

            if (!oDataSource && sDataSourceName === "productApiService") {
                oDataSource = oDataSources.productService;
            }

            if (!oDataSource && sDataSourceName === "productDescriptionService") {
                oDataSource = oDataSources.productService || oDataSources.productApiService;
            }

            if (!oDataSource && sDataSourceName === "productEanService") {
                oDataSource = oDataSources.productService || oDataSources.productApiService;
            }

            if (!oDataSource && sDataSourceName === "stockListService") {
                oDataSource = oDataSources.taskConfirmationService;
            }

            if (!oDataSource && sDataSourceName === "binToBinCreateTaskService") {
                oDataSource = oDataSources.taskConfirmationService;
            }

            if (!oDataSource || !oDataSource.uri) {
                throw new Error("No se encontró el dataSource " + sDataSourceName + " en el manifest.json.");
            }

            var sBaseUrl = String(oDataSource.uri || "");
            var sUrl = this._joinUrl(sBaseUrl, sPath || "");
            var oHeaders = {
                "Accept": "application/json"
            };

            if (mQueryParams && Object.keys(mQueryParams).length > 0) {
                sUrl += (sUrl.indexOf("?") >= 0 ? "&" : "?") + this._buildQueryString(mQueryParams);
            }

            if (sMethod !== "GET") {
                oHeaders["Content-Type"] = "application/json";

                try {
                    oHeaders["x-csrf-token"] = await this._getCsrfToken(sBaseUrl);
                } catch (oTokenError) {
                    console.warn("No fue posible obtener CSRF token. Se intenta continuar.", oTokenError);
                }
            }

            var oResponse = await fetch(sUrl, {
                method: sMethod,
                credentials: "include",
                headers: oHeaders,
                body: sMethod === "GET" ? undefined : JSON.stringify(oPayload || {})
            });

            if (!oResponse.ok) {
                throw await this._buildRequestError(oResponse);
            }

            if (oResponse.status === 204) {
                return {};
            }

            var sText = await oResponse.text();

            if (!sText) {
                return {};
            }

            try {
                return JSON.parse(sText);
            } catch (oParseError) {
                return {
                    rawText: sText
                };
            }
        },

        _getCsrfToken: async function (sBaseUrl) {
            var sNormalizedBaseUrl = String(sBaseUrl || "");
            var sToken = this._csrfTokens[sNormalizedBaseUrl];

            if (sToken) {
                return sToken;
            }

            var oResponse = await fetch(sNormalizedBaseUrl, {
                method: "GET",
                credentials: "include",
                headers: {
                    "Accept": "application/json",
                    "x-csrf-token": "Fetch"
                }
            });

            if (!oResponse.ok) {
                throw await this._buildRequestError(oResponse);
            }

            sToken = oResponse.headers.get("x-csrf-token") || "";

            if (sToken) {
                this._csrfTokens[sNormalizedBaseUrl] = sToken;
            }

            return sToken;
        },

        _joinUrl: function (sBaseUrl, sPath) {
            sBaseUrl = String(sBaseUrl || "");
            sPath = String(sPath || "");

            if (!sPath) {
                return sBaseUrl;
            }

            if (sBaseUrl.slice(-1) === "/" && sPath.charAt(0) === "/") {
                return sBaseUrl + sPath.substring(1);
            }

            if (sBaseUrl.slice(-1) !== "/" && sPath.charAt(0) !== "/") {
                return sBaseUrl + "/" + sPath;
            }

            return sBaseUrl + sPath;
        },

        _buildQueryString: function (mParams) {
            return Object.keys(mParams || {})
                .filter(function (sKey) {
                    return mParams[sKey] !== undefined && mParams[sKey] !== null && mParams[sKey] !== "";
                })
                .map(function (sKey) {
                    return encodeURIComponent(sKey) + "=" + encodeURIComponent(mParams[sKey]);
                })
                .join("&");
        },

        _buildRequestError: async function (oResponse) {
            var sText = "";
            var sMessage = "Error HTTP " + oResponse.status + " " + oResponse.statusText;

            try {
                sText = await oResponse.text();

                if (sText) {
                    try {
                        var oError = JSON.parse(sText);

                        sMessage =
                            oError.error &&
                            (
                                (oError.error.message && (oError.error.message.value || oError.error.message)) ||
                                oError.error.innererror
                            )
                                ? String((oError.error.message && (oError.error.message.value || oError.error.message)) || oError.error.innererror)
                                : sText;
                    } catch (oParseError) {
                        sMessage = sText;
                    }
                }
            } catch (oTextError) {
                // Se mantiene mensaje HTTP base.
            }

            return {
                message: sMessage,
                status: oResponse.status,
                statusText: oResponse.statusText
            };
        },

        _extractErrorMessage: function (oError, sDefaultMessage) {
            if (!oError) {
                return sDefaultMessage;
            }

            if (typeof oError === "string") {
                return oError;
            }

            if (oError.message) {
                return oError.message;
            }

            if (oError.responseText) {
                return oError.responseText;
            }

            try {
                return JSON.stringify(oError);
            } catch (e) {
                return sDefaultMessage;
            }
        }

    });
});
