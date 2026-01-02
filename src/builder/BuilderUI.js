export class BuilderUI {
    constructor(builder) {
        this.builder = builder;
        this.app = builder.app;
        
        // Modal UI
        this.modalOverlay = document.getElementById('modal-overlay');
        this.keybindDisplay = document.getElementById('keybind-display');
        this.btnCancel = document.getElementById('btn-cancel-bind');
        this.btnConfirm = document.getElementById('btn-confirm-bind');
        this.modalThrustControl = document.getElementById('modal-thrust-control');
        this.modalThrustSlider = document.getElementById('modal-thrust-slider');
        this.modalThrustInput = document.getElementById('modal-thrust-input');
        this.modalThrustVal = document.getElementById('modal-thrust-val');
        this.modalPrompt = document.getElementById('modal-prompt');

        // Motor-specific modal elements
        this.modalMotorMode = document.getElementById('modal-motor-mode');
        this.modalBidirKeys = document.getElementById('modal-bidir-keys');
        this.modalOnewayOptions = document.getElementById('modal-oneway-options');
        this.keybindCCW = document.getElementById('keybind-ccw');
        this.keybindCW = document.getElementById('keybind-cw');

        // Details UI
        this.detailsPanel = document.getElementById('details-panel');
        this.detailName = document.getElementById('detail-name');
        this.detailMass = document.getElementById('detail-mass');
        this.keybindControl = document.getElementById('keybind-control');
        this.detailKeyVal = document.getElementById('detail-key-val');
        this.btnChangeKey = document.getElementById('btn-change-key');
        this.thrustControl = document.getElementById('thrust-control');
        this.thrustSlider = document.getElementById('detail-thrust-slider');
        this.thrustInput = document.getElementById('detail-thrust-input');

        this.springControl = document.getElementById('spring-control');
        this.stiffnessSlider = document.getElementById('detail-stiffness-slider');
        this.stiffnessInput = document.getElementById('detail-stiffness-input');
        this.dampingSlider = document.getElementById('detail-damping-slider');
        this.dampingInput = document.getElementById('detail-damping-input');

        this.fuelControl = document.getElementById('fuel-control');
        this.fuelVal = document.getElementById('detail-fuel-val');
        this.containerMassVal = document.getElementById('detail-container-mass');

        // Motor UI
        this.motorControl = document.getElementById('motor-control');
        this.motorActivationSelect = document.getElementById('detail-motor-activation');
        this.motorSpeedSlider = document.getElementById('detail-motor-speed-slider');
        this.motorSpeedInput = document.getElementById('detail-motor-speed-input');
        this.motorTorqueSlider = document.getElementById('detail-motor-torque-slider');
        this.motorTorqueInput = document.getElementById('detail-motor-torque-input');
        this.motorSpindownSlider = document.getElementById('detail-motor-spindown-slider');
        this.motorSpindownInput = document.getElementById('detail-motor-spindown-input');

        // Ball & Socket UI
        this.ballSocketControl = document.getElementById('ball-socket-control');
        this.bsStandardControls = document.getElementById('bs-standard-controls');
        this.bsSuspensionControls = document.getElementById('bs-suspension-controls');
        this.limitLinYMin = document.getElementById('limit-lin-y-min');
        this.limitLinYMax = document.getElementById('limit-lin-y-max');

        this.lockX = document.getElementById('lock-x');
        this.lockY = document.getElementById('lock-y');
        this.lockZ = document.getElementById('lock-z');
        this.lockRX = document.getElementById('lock-rx');
        this.lockRY = document.getElementById('lock-ry');
        this.lockRZ = document.getElementById('lock-rz');
        
        this.limitRX = document.getElementById('limit-rx');
        this.limitRY = document.getElementById('limit-ry');
        this.limitRZ = document.getElementById('limit-rz');
        this.labelLockLin = document.getElementById('label-lock-lin');
        this.containerLockLin = document.getElementById('container-lock-lin');

        // Joint Motor UI
        this.jointAxisSelect = document.getElementById('detail-joint-axis');
        this.jointMotorSettings = document.getElementById('joint-motor-settings');
        this.btnJointKeybind = document.getElementById('btn-joint-keybind');
        this.jointSpeedSlider = document.getElementById('detail-joint-speed-slider');
        this.jointSpeedInput = document.getElementById('detail-joint-speed-input');
        this.jointForceSlider = document.getElementById('detail-joint-force-slider');
        this.jointForceInput = document.getElementById('detail-joint-force-input');

        this.btnDeletePart = document.getElementById('btn-delete-part');
        this.btnCloseDetails = document.getElementById('btn-close-details');
        
        this.builderInstructions = document.getElementById('builder-instructions');
        
        // State
        this.selectedDetailPart = null;
        this.rebindMode = false;
        this.rebindTarget = null;
        this.pendingKeybind = null;
        this.pendingPartDef = null;
        
        this.motorModalMode = 'bidirectional';
        this.activeKeyInput = null;
        this.pendingKeyCCW = null;
        this.pendingKeyCW = null;

        this.setupEventListeners();
    }

    isModalHidden() {
        return this.modalOverlay.classList.contains('hidden');
    }

    setupEventListeners() {
        this.btnCancel.addEventListener('click', () => this.hideKeybindModal());
        if (this.btnConfirm) this.btnConfirm.addEventListener('click', () => this.confirmMotorKeybind());

        document.querySelectorAll('input[name="motor-mode"]').forEach(radio => {
            radio.addEventListener('change', (e) => {
                this.motorModalMode = e.target.value;
                this.updateMotorModalUI();
            });
        });

        if (this.keybindCCW) this.keybindCCW.addEventListener('click', () => this.setActiveKeyInput('ccw'));
        if (this.keybindCW) this.keybindCW.addEventListener('click', () => this.setActiveKeyInput('cw'));

        this.modalThrustSlider.addEventListener('input', (e) => {
            this.modalThrustVal.innerText = e.target.value;
            this.modalThrustInput.value = e.target.value;
        });
        this.modalThrustInput.addEventListener('input', (e) => {
            let val = parseFloat(e.target.value) || 0;
            this.modalThrustSlider.value = val;
            this.modalThrustVal.innerText = this.modalThrustSlider.value;
        });

        this.btnCloseDetails.addEventListener('click', () => this.hideDetails());
        this.btnDeletePart.addEventListener('click', () => this.builder.placer.deleteSelectedPart());
        
        this.setupDetailControls();
        this.setupBallSocketControls();
        this.setupJointMotorControls();
    }

    setupDetailControls() {
        this.thrustSlider.addEventListener('input', (e) => {
            this.thrustInput.value = e.target.value;
            this.updateThrust(e.target.value);
        });
        this.thrustInput.addEventListener('input', (e) => {
            let val = parseFloat(e.target.value) || 0;
            this.thrustSlider.value = val;
            this.updateThrust(this.thrustSlider.value);
        });

        if (this.stiffnessSlider) {
            this.stiffnessSlider.addEventListener('input', (e) => {
                this.stiffnessInput.value = e.target.value;
                this.updateSuspension(e.target.value, null);
            });
        }
        if (this.stiffnessInput) {
            this.stiffnessInput.addEventListener('input', (e) => {
                let val = parseFloat(e.target.value) || 0;
                this.stiffnessSlider.value = val;
                this.updateSuspension(this.stiffnessSlider.value, null);
            });
        }
        // ... Damping similar ...
        if (this.dampingSlider) {
            this.dampingSlider.addEventListener('input', (e) => {
                this.dampingInput.value = e.target.value;
                this.updateSuspension(null, e.target.value);
            });
        }
        if (this.dampingInput) {
            this.dampingInput.addEventListener('input', (e) => {
                let val = parseFloat(e.target.value) || 0;
                this.dampingSlider.value = val;
                this.updateSuspension(null, this.dampingSlider.value);
            });
        }

        // Motor UI Handlers
        if (this.motorActivationSelect) {
            this.motorActivationSelect.addEventListener('change', (e) => this.updateMotor(null, null, null, e.target.value));
        }
        if (this.motorSpeedSlider) {
            this.motorSpeedSlider.addEventListener('input', (e) => {
                this.motorSpeedInput.value = e.target.value;
                this.updateMotor(e.target.value, null, null);
            });
        }
        if (this.motorSpeedInput) {
            this.motorSpeedInput.addEventListener('input', (e) => {
                let val = parseFloat(e.target.value) || 0;
                this.motorSpeedSlider.value = val;
                this.updateMotor(this.motorSpeedSlider.value, null, null);
            });
        }
        if (this.motorTorqueSlider) {
            this.motorTorqueSlider.addEventListener('input', (e) => {
                this.motorTorqueInput.value = e.target.value;
                this.updateMotor(null, e.target.value, null);
            });
        }
        if (this.motorTorqueInput) {
            this.motorTorqueInput.addEventListener('input', (e) => {
                let val = parseFloat(e.target.value) || 0;
                this.motorTorqueSlider.value = val;
                this.updateMotor(null, this.motorTorqueSlider.value, null);
            });
        }
        if (this.motorSpindownSlider) {
            this.motorSpindownSlider.addEventListener('input', (e) => {
                this.motorSpindownInput.value = e.target.value;
                this.updateMotor(null, null, e.target.value);
            });
        }
        if (this.motorSpindownInput) {
            this.motorSpindownInput.addEventListener('input', (e) => {
                let val = parseFloat(e.target.value) || 1;
                this.motorSpindownSlider.value = val;
                this.updateMotor(null, null, this.motorSpindownSlider.value);
            });
        }

        this.btnChangeKey.addEventListener('click', () => {
            if (this.selectedDetailPart) {
                this.rebindMode = true;
                const partDef = this.app.partManager.getPart(this.selectedDetailPart.partName);
                this.showKeybindModal(partDef);
            }
        });
    }

    setupBallSocketControls() {
        const updateBallSocketData = () => {
            if (this.selectedDetailPart) {
                const partDef = this.app.partManager.getPart(this.selectedDetailPart.partName);
                const isBallSocket = partDef && partDef.category === 'Ball & Socket';
                const isSuspension = partDef && partDef.category === 'suspension';

                if (isSuspension) {
                    this.selectedDetailPart.lockedAxes = { x: true, y: false, z: true, rx: true, ry: true, rz: true };
                    this.selectedDetailPart.springs = { x: false, y: true, z: false, rx: false, ry: false, rz: false };
                    
                    const min = parseFloat(this.limitLinYMin.value);
                    const max = parseFloat(this.limitLinYMax.value);
                    if (!isNaN(min) && !isNaN(max)) {
                         this.selectedDetailPart.linearLimits = { y: [Math.min(min, max), Math.max(min, max)] };
                    }
                } else {
                    this.selectedDetailPart.lockedAxes = {
                        x: isBallSocket ? true : this.lockX.checked,
                        y: isBallSocket ? true : this.lockY.checked,
                        z: isBallSocket ? true : this.lockZ.checked,
                        rx: this.lockRX.checked,
                        ry: this.lockRY.checked,
                        rz: this.lockRZ.checked
                    };
    
                    this.selectedDetailPart.springs = {
                        x: isBallSocket ? false : !this.lockX.checked,
                        y: isBallSocket ? false : !this.lockY.checked,
                        z: isBallSocket ? false : !this.lockZ.checked,
                        rx: !this.lockRX.checked,
                        ry: !this.lockRY.checked,
                        rz: !this.lockRZ.checked
                    };
                }
                
                const clampLimit = (val) => Math.min(30, Math.max(1, parseFloat(val) || 1));
                this.selectedDetailPart.angularLimits = {
                    x: clampLimit(this.limitRX.value),
                    y: clampLimit(this.limitRY.value),
                    z: clampLimit(this.limitRZ.value)
                };
            }
        };

        const bsInputs = [
            this.lockX, this.lockY, this.lockZ, this.lockRX, this.lockRY, this.lockRZ,
            this.limitRX, this.limitRY, this.limitRZ,
            this.limitLinYMin, this.limitLinYMax
        ];
        
        bsInputs.forEach(el => {
            if (el) el.addEventListener('change', updateBallSocketData);
        });

        // Steppers
        document.querySelectorAll('.stepper').forEach(stepper => {
            const targetId = stepper.dataset.target;
            const input = document.getElementById(targetId);
            const display = stepper.querySelector('.step-val');
            const btnDown = stepper.querySelector('.step-btn.down');
            const btnUp = stepper.querySelector('.step-btn.up');

            const updateStepper = (newVal) => {
                if (newVal > 1) newVal = Math.round(newVal / 5) * 5;
                newVal = Math.min(30, Math.max(1, newVal));
                
                input.value = newVal;
                display.innerHTML = newVal + '&deg;';
                updateBallSocketData();
            };

            btnDown.addEventListener('click', () => {
                let current = parseInt(input.value) || 0;
                updateStepper(current - 5);
            });

            btnUp.addEventListener('click', () => {
                let current = parseInt(input.value) || 0;
                updateStepper(current + 5);
            });
        });
    }

    setupJointMotorControls() {
        if (this.jointAxisSelect) {
            this.jointAxisSelect.addEventListener('change', (e) => {
                if (this.selectedDetailPart) {
                    this.selectedDetailPart.actuatorAxis = e.target.value;
                    if (e.target.value !== 'none') {
                        this.jointMotorSettings.classList.remove('hidden');
                    } else {
                        this.jointMotorSettings.classList.add('hidden');
                    }
                }
            });
        }
        
        if (this.btnJointKeybind) {
            this.btnJointKeybind.addEventListener('click', () => {
                if (this.selectedDetailPart) {
                    this.rebindMode = true;
                    this.rebindTarget = 'actuator'; 
                    const partDef = this.app.partManager.getPart(this.selectedDetailPart.partName);
                    this.showKeybindModal(partDef);
                }
            });
        }
        
        const updateJointMotor = (speed, force) => {
            if (this.selectedDetailPart) {
                if (speed !== null) this.selectedDetailPart.actuatorSpeed = parseFloat(speed);
                if (force !== null) this.selectedDetailPart.actuatorForce = parseFloat(force);
            }
        };

        if (this.jointSpeedSlider) {
             this.jointSpeedSlider.addEventListener('input', (e) => {
                 this.jointSpeedInput.value = e.target.value;
                 updateJointMotor(e.target.value, null);
             });
        }
        if (this.jointSpeedInput) {
             this.jointSpeedInput.addEventListener('input', (e) => {
                 let val = parseFloat(e.target.value) || 0;
                 this.jointSpeedSlider.value = val;
                 updateJointMotor(val, null);
             });
        }
        if (this.jointForceSlider) {
             this.jointForceSlider.addEventListener('input', (e) => {
                 this.jointForceInput.value = e.target.value;
                 updateJointMotor(null, e.target.value);
             });
        }
        if (this.jointForceInput) {
             this.jointForceInput.addEventListener('input', (e) => {
                 let val = parseFloat(e.target.value) || 0;
                 this.jointForceSlider.value = val;
                 updateJointMotor(null, val, null);
             });
        }
    }

    updateThrust(val) {
        if (this.selectedDetailPart) {
            this.selectedDetailPart.thrust = parseFloat(val);
        }
    }

    updateSuspension(stiffness, damping) {
        if (this.selectedDetailPart) {
            if (stiffness !== null) {
                this.selectedDetailPart.stiffness = parseFloat(stiffness);
            }
            if (damping !== null) {
                this.selectedDetailPart.damping = parseFloat(damping);
            }
        }
    }

    updateMotor(speed, torque, spinDownRate, activationMode) {
        if (this.selectedDetailPart) {
            if (speed !== null && speed !== undefined) this.selectedDetailPart.speed = parseFloat(speed);
            if (torque !== null && torque !== undefined) this.selectedDetailPart.torque = parseFloat(torque);
            if (spinDownRate !== null && spinDownRate !== undefined) this.selectedDetailPart.spinDownRate = parseFloat(spinDownRate);
            if (activationMode !== null && activationMode !== undefined) this.selectedDetailPart.activationMode = activationMode;
        }
    }

    showDetails(part) {
        this.selectedDetailPart = part;
        const partDef = this.app.partManager.getPart(part.partName);
        this.detailName.innerText = partDef ? (partDef.displayName || part.partName) : part.partName;
        this.detailMass.innerText = (part.mass || 0).toFixed(1);
        
        if (this.app.postProcessor) {
            this.app.postProcessor.setSelection(part.mesh);
        }

        if (partDef.category === 'thruster' || partDef.category === 'motors') {
            this.thrustControl.classList.remove('hidden');
            if (partDef.category === 'motors') {
                this.thrustControl.classList.add('hidden'); // Hide thrust slider for motor

                if (this.motorControl) {
                    this.motorControl.classList.remove('hidden');
                    const speed = part.speed ?? partDef.speed ?? 10.0;
                    const torque = part.torque ?? partDef.torque ?? 500.0;
                    const spinDownRate = part.spinDownRate ?? partDef.spinDownRate ?? 5.0;

                    const isBidirectional = part.motorOperationMode === 'bidirectional';
                    if (this.motorActivationSelect) {
                        const selectParent = this.motorActivationSelect.closest('.control-row');
                        if (selectParent) {
                            selectParent.style.display = isBidirectional ? 'none' : '';
                        }
                        if (!isBidirectional) {
                            this.motorActivationSelect.value = part.activationMode ?? 'hold';
                        }
                    }

                    if (this.motorSpeedSlider) this.motorSpeedSlider.value = speed;
                    if (this.motorSpeedInput) this.motorSpeedInput.value = speed;
                    if (this.motorTorqueSlider) this.motorTorqueSlider.value = torque;
                    if (this.motorTorqueInput) this.motorTorqueInput.value = torque;
                    if (this.motorSpindownSlider) this.motorSpindownSlider.value = spinDownRate;
                    if (this.motorSpindownInput) this.motorSpindownInput.value = spinDownRate;
                }
            } else {
                if (this.motorControl) this.motorControl.classList.add('hidden');
                this.thrustSlider.max = part.maxThrust || partDef.maxThrust || 1000;
                this.thrustInput.max = this.thrustSlider.max;
                this.thrustSlider.value = part.thrust;
                this.thrustInput.value = part.thrust;
            }

            this.keybindControl.classList.remove('hidden');
            this.updateDetailKeyDisplay(part);
        } else {
            this.thrustControl.classList.add('hidden');
            if (this.motorControl) this.motorControl.classList.add('hidden');
            this.keybindControl.classList.add('hidden');
        }

        if (partDef.category === 'fuel_tank') {
            this.fuelControl.classList.remove('hidden');
            this.fuelVal.innerText = partDef.fuelMass || 0;
            this.containerMassVal.innerText = partDef.containerMass || 0;
        } else {
            this.fuelControl.classList.add('hidden');
        }
        
        if (partDef.category === 'Ball & Socket') {
            this.ballSocketControl.classList.remove('hidden');
            this.bsStandardControls.classList.remove('hidden');
            this.bsSuspensionControls.classList.add('hidden');
            
            this.labelLockLin.classList.add('hidden');
            this.containerLockLin.classList.add('hidden');

            if (part.lockedAxes && part.lockedAxes.ry === undefined) {
                 part.lockedAxes.ry = true; 
            }

            const la = part.lockedAxes || { x:true, y:true, z:true, rx:false, ry:true, rz:false };
            this.lockX.checked = true; 
            this.lockY.checked = true;
            this.lockZ.checked = true;
            this.lockRX.checked = la.rx;
            this.lockRY.checked = la.ry; 
            this.lockRZ.checked = la.rz;

            const al = part.angularLimits || { x:30, y:30, z:30 };
            this.limitRX.value = Math.min(30, Math.max(1, al.x));
            this.limitRY.value = Math.min(30, Math.max(1, al.y));
            this.limitRZ.value = Math.min(30, Math.max(1, al.z));
            
            document.getElementById('disp-limit-rx').innerHTML = this.limitRX.value + '&deg;';
            document.getElementById('disp-limit-ry').innerHTML = this.limitRY.value + '&deg;';
            document.getElementById('disp-limit-rz').innerHTML = this.limitRZ.value + '&deg;';

            if (this.jointAxisSelect) {
                const axis = part.actuatorAxis || 'none';
                this.jointAxisSelect.value = axis;
                if (axis !== 'none') {
                    this.jointMotorSettings.classList.remove('hidden');
                } else {
                    this.jointMotorSettings.classList.add('hidden');
                }
            }
            if (this.btnJointKeybind) {
                const k1 = (part.actuatorKeyCCW || 'None').toUpperCase();
                const k2 = (part.actuatorKeyCW || 'None').toUpperCase();
                this.btnJointKeybind.innerText = `${k1} / ${k2}`;
            }
            if (this.jointSpeedSlider) {
                const speed = part.actuatorSpeed ?? 10;
                this.jointSpeedSlider.value = speed;
                this.jointSpeedInput.value = speed;
            }
            if (this.jointForceSlider) {
                const force = part.actuatorForce ?? 500;
                this.jointForceSlider.value = force;
                this.jointForceInput.value = force;
            }
        } else {
            this.ballSocketControl.classList.add('hidden');
        }

        if (partDef.category === 'Ball & Socket' || partDef.category === 'suspension') {
            const isSuspension = partDef.category === 'suspension';
            this.springControl.classList.remove('hidden');
            
            const stiffnessLabel = document.getElementById('label-stiffness');
            if (stiffnessLabel) {
                stiffnessLabel.innerText = isSuspension ? "Spring Stiffness" : "Joint Stiffness";
            }
            
             const sVal = part.stiffness ?? partDef.stiffness ?? 100;
             const dVal = part.damping ?? partDef.damping ?? 15.0;
             this.stiffnessSlider.value = sVal;
             this.stiffnessInput.value = sVal;
             this.dampingSlider.value = dVal;
             this.dampingInput.value = dVal;
        } else {
            this.springControl.classList.add('hidden');
        }

        this.detailsPanel.classList.remove('hidden');
    }

    hideDetails() {
        this.detailsPanel.classList.add('hidden');
        this.selectedDetailPart = null;
        if (this.app.postProcessor) {
            this.app.postProcessor.setSelection(null);
        }
    }

    showKeybindModal(partDef) {
        this.pendingPartDef = partDef;
        this.pendingKeybind = this.rebindMode ? this.selectedDetailPart.keybind : null;

        const isMotor = partDef.category === 'motors';
        const titleEl = document.getElementById('modal-title');
        if (titleEl) {
            if (isMotor) titleEl.innerText = "Motor Keybind";
            else if (partDef.category === 'thruster') titleEl.innerText = "Thruster Keybind";
            else titleEl.innerText = "Part Keybind";
        }

        this.pendingKeyCCW = null;
        this.pendingKeyCW = null;
        this.activeKeyInput = null;

        if (isMotor || this.rebindTarget === 'actuator') {
            if (this.rebindTarget === 'actuator') {
                 this.modalMotorMode.classList.add('hidden');
            } else {
                 this.modalMotorMode.classList.remove('hidden');
            }

            if (this.rebindMode && this.selectedDetailPart) {
                if (this.rebindTarget === 'actuator') {
                     this.motorModalMode = 'bidirectional';
                     this.pendingKeyCCW = this.selectedDetailPart.actuatorKeyCCW || null;
                     this.pendingKeyCW = this.selectedDetailPart.actuatorKeyCW || null;
                } else {
                    const existingMode = this.selectedDetailPart.motorOperationMode || 'bidirectional';
                    this.motorModalMode = existingMode;
                    document.querySelector(`input[name="motor-mode"][value="${existingMode}"]`).checked = true;
    
                    if (existingMode === 'bidirectional') {
                        this.pendingKeyCCW = this.selectedDetailPart.keybindCCW || null;
                        this.pendingKeyCW = this.selectedDetailPart.keybindCW || null;
                    } else {
                        this.pendingKeybind = this.selectedDetailPart.keybind || null;
                        const dir = this.selectedDetailPart.motorDirection || 'cw';
                        const activation = this.selectedDetailPart.activationMode || 'hold';
                        document.querySelector(`input[name="motor-direction"][value="${dir}"]`).checked = true;
                        document.querySelector(`input[name="motor-activation"][value="${activation}"]`).checked = true;
                    }
                }
            } else {
                this.motorModalMode = 'bidirectional';
                document.querySelector('input[name="motor-mode"][value="bidirectional"]').checked = true;
                document.querySelector('input[name="motor-direction"][value="cw"]').checked = true;
                document.querySelector('input[name="motor-activation"][value="hold"]').checked = true;
            }
            this.updateMotorModalUI();
        } else {
            this.modalMotorMode.classList.add('hidden');
            this.modalBidirKeys.classList.add('hidden');
            this.modalOnewayOptions.classList.add('hidden');
            this.keybindDisplay.classList.remove('hidden');
            this.btnConfirm.classList.add('hidden');
            this.modalPrompt.innerText = "What key should operate this part?";
            this.keybindDisplay.innerText = this.pendingKeybind ? this.pendingKeybind.toUpperCase() : "Press a key...";
        }

        if (partDef.maxThrust > 0) {
            this.modalThrustControl.classList.remove('hidden');
            this.modalThrustSlider.max = partDef.maxThrust;
            this.modalThrustInput.max = partDef.maxThrust;
            const currentThrust = this.rebindMode ? this.selectedDetailPart.thrust : (partDef.maxThrust * 0.5);
            this.modalThrustSlider.value = currentThrust;
            this.modalThrustInput.value = currentThrust;
            this.modalThrustVal.innerText = currentThrust;
        } else {
            this.modalThrustControl.classList.add('hidden');
        }

        this.modalOverlay.classList.remove('hidden');
    }

    hideKeybindModal() {
        this.modalOverlay.classList.add('hidden');
        this.pendingPartDef = null;
        this.pendingKeybind = null;
        this.rebindMode = false;
    }

    updateMotorModalUI() {
        if (this.motorModalMode === 'bidirectional') {
            this.modalBidirKeys.classList.remove('hidden');
            this.modalOnewayOptions.classList.add('hidden');
            this.keybindDisplay.classList.add('hidden');
            this.btnConfirm.classList.remove('hidden');
            this.modalPrompt.innerText = "Assign keys for each direction:";

            const ccwDisplay = this.pendingKeyCCW
                ? ((this.pendingKeyCCW === ' ' || this.pendingKeyCCW === 'space') ? 'SPACE' : this.pendingKeyCCW.toUpperCase())
                : 'Press key...';
            const cwDisplay = this.pendingKeyCW
                ? ((this.pendingKeyCW === ' ' || this.pendingKeyCW === 'space') ? 'SPACE' : this.pendingKeyCW.toUpperCase())
                : 'Press key...';
            this.keybindCCW.innerText = ccwDisplay;
            this.keybindCW.innerText = cwDisplay;

            if (!this.pendingKeyCCW) this.setActiveKeyInput('ccw');
            else if (!this.pendingKeyCW) this.setActiveKeyInput('cw');

            this.updateConfirmButtonState();
        } else {
            this.modalBidirKeys.classList.add('hidden');
            this.modalOnewayOptions.classList.remove('hidden');
            this.keybindDisplay.classList.remove('hidden');
            this.btnConfirm.classList.add('hidden');
            this.modalPrompt.innerText = "What key should operate this motor?";

            this.keybindDisplay.innerText = this.pendingKeybind
                ? ((this.pendingKeybind === ' ' || this.pendingKeybind === 'space') ? 'SPACE' : this.pendingKeybind.toUpperCase())
                : "Press a key...";
            this.activeKeyInput = null;
        }
    }

    setActiveKeyInput(which) {
        this.activeKeyInput = which;
        this.keybindCCW.classList.toggle('active', which === 'ccw');
        this.keybindCW.classList.toggle('active', which === 'cw');
    }

    updateConfirmButtonState() {
        const canConfirm = this.pendingKeyCCW && this.pendingKeyCW;
        this.btnConfirm.disabled = !canConfirm;
        this.btnConfirm.style.opacity = canConfirm ? '1' : '0.5';
    }

    handleModalKeyInput(e) {
        const key = e.key.toLowerCase();
        const thrustValue = parseFloat(this.modalThrustSlider.value);
        const isMotor = this.pendingPartDef && this.pendingPartDef.category === 'motors';
        const isActuator = this.rebindTarget === 'actuator';

        if ((isMotor || isActuator) && this.motorModalMode === 'bidirectional' && this.activeKeyInput) {
            const displayKey = (key === ' ' || key === 'space') ? 'SPACE' : key.toUpperCase();
            if (this.activeKeyInput === 'ccw') {
                this.pendingKeyCCW = key;
                this.keybindCCW.innerText = displayKey;
            } else if (this.activeKeyInput === 'cw') {
                this.pendingKeyCW = key;
                this.keybindCW.innerText = displayKey;
            }
            this.updateConfirmButtonState();
            return;
        }

        if (this.rebindMode && this.selectedDetailPart) {
            if (this.rebindTarget === 'actuator') {
                this.selectedDetailPart.actuatorKey = key;
                if (this.btnJointKeybind) this.btnJointKeybind.innerText = key.toUpperCase();
                this.hideKeybindModal();
                this.rebindMode = false;
                this.rebindTarget = null;
                return;
            }

            const partDef = this.app.partManager.getPart(this.selectedDetailPart.partName);
            const isMotorRebind = partDef && partDef.category === 'motors';

            if (isMotorRebind && this.motorModalMode === 'bidirectional') {
                return;
            }

            this.selectedDetailPart.keybind = key;
            this.selectedDetailPart.thrust = thrustValue;

            if (isMotorRebind && this.motorModalMode === 'oneway') {
                const direction = document.querySelector('input[name="motor-direction"]:checked')?.value || 'cw';
                const activation = document.querySelector('input[name="motor-activation"]:checked')?.value || 'hold';
                this.selectedDetailPart.motorOperationMode = 'oneway';
                this.selectedDetailPart.motorDirection = direction;
                this.selectedDetailPart.activationMode = activation;
                this.selectedDetailPart.keybindCCW = null;
                this.selectedDetailPart.keybindCW = null;
            }

            this.updateDetailKeyDisplay(this.selectedDetailPart);
            this.hideKeybindModal();
        } else if (this.pendingPartDef) {
            if (isMotor && this.motorModalMode === 'bidirectional') {
                return;
            }
            this.builder.placer.finalizePlacement(this.pendingPartDef, key, thrustValue);
            this.hideKeybindModal();
        }
    }

    confirmMotorKeybind() {
        if (!this.pendingKeyCCW || !this.pendingKeyCW) return;
        const thrustValue = parseFloat(this.modalThrustSlider.value);

        if (this.rebindTarget === 'actuator' && this.selectedDetailPart) {
            this.selectedDetailPart.actuatorKeyCCW = this.pendingKeyCCW;
            this.selectedDetailPart.actuatorKeyCW = this.pendingKeyCW;
            this.showDetails(this.selectedDetailPart);
            this.hideKeybindModal();
            this.rebindTarget = null;
            this.rebindMode = false;
            return;
        }

        if (this.rebindMode && this.selectedDetailPart) {
            this.selectedDetailPart.motorOperationMode = 'bidirectional';
            this.selectedDetailPart.keybindCCW = this.pendingKeyCCW;
            this.selectedDetailPart.keybindCW = this.pendingKeyCW;
            this.selectedDetailPart.keybind = null; 
            this.selectedDetailPart.motorDirection = null;

            this.updateDetailKeyDisplay(this.selectedDetailPart);
            this.hideKeybindModal();
        } else if (this.pendingPartDef) {
            this.builder.placer.finalizePlacementBidirectional(this.pendingPartDef, this.pendingKeyCCW, this.pendingKeyCW, thrustValue);
            this.hideKeybindModal();
        }
    }

    updateDetailKeyDisplay(part) {
        if (!part) return;
        const partDef = this.app.partManager.getPart(part.partName);
        const isMotor = partDef && partDef.category === 'motors';

        if (isMotor && part.motorOperationMode === 'bidirectional') {
            const ccwKey = (part.keybindCCW === ' ' || part.keybindCCW === 'space') ? 'SPACE' : (part.keybindCCW || '?').toUpperCase();
            const cwKey = (part.keybindCW === ' ' || part.keybindCW === 'space') ? 'SPACE' : (part.keybindCW || '?').toUpperCase();
            this.detailKeyVal.innerHTML = `<span style="font-size:0.8em;">CCW:</span>${ccwKey} <span style="font-size:0.8em;">CW:</span>${cwKey}`;
        } else {
            const displayKey = (part.keybind === ' ' || part.keybind === 'space') ? 'SPACE' : (part.keybind || 'None').toUpperCase();
            this.detailKeyVal.innerText = displayKey;
        }
    }

    updateInstructions() {
        if (!this.builderInstructions) return;
        
        const isPlacing = !!this.builder.placer.currentPartName;
        
        let html = `<b>Left Mouse</b>` +
                   `Drag to rotate<br>` +
                   `${isPlacing ? 'Click to attach part' : 'Click to select a part'}<br>` +
                   `<b>Right Mouse</b>` +
                   `Drag to pan<br>` +
                   `${isPlacing ? 'Click to cycle sockets<br>' : ''}` +
                   `<b>Mouse Wheel</b>` +
                   `Zoom`;
                   
        this.builderInstructions.innerHTML = html;
    }
}
