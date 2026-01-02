export class GForceDevTools {
    constructor(simulator) {
        this.simulator = simulator;
        this.isActive = false;

        this.initUI();
    }

    initUI() {
        // Create container for dev tools
        this.container = document.createElement('div');
        this.container.style.position = 'absolute';
        this.container.style.top = '10px';
        this.container.style.right = '10px';
        this.container.style.width = '280px';
        this.container.style.backgroundColor = 'rgba(0, 0, 0, 0.85)';
        this.container.style.color = '#eee';
        this.container.style.padding = '15px';
        this.container.style.display = 'none';
        this.container.style.flexDirection = 'column';
        this.container.style.gap = '12px';
        this.container.style.zIndex = '1000';
        this.container.style.borderRadius = '8px';
        this.container.style.border = '1px solid #444';
        this.container.style.fontFamily = 'monospace';

        // Header
        const header = document.createElement('div');
        header.style.display = 'flex';
        header.style.justifyContent = 'space-between';
        header.style.alignItems = 'center';

        const title = document.createElement('h3');
        title.textContent = 'G-Force Settings';
        title.style.margin = '0';
        title.style.fontSize = '16px';
        title.style.color = '#64ffda';

        header.appendChild(title);
        this.container.appendChild(header);

        // Info text
        const info = document.createElement('div');
        info.style.fontSize = '11px';
        info.style.color = '#aaa';
        info.style.marginBottom = '5px';
        info.textContent = 'Adjust the G-force limit for structural failure';
        this.container.appendChild(info);

        // G-Force Threshold Control
        const thresholdRow = document.createElement('div');
        thresholdRow.style.display = 'flex';
        thresholdRow.style.flexDirection = 'column';
        thresholdRow.style.gap = '8px';

        const label = document.createElement('label');
        label.style.fontSize = '12px';
        label.style.color = '#64ffda';
        label.style.fontWeight = 'bold';
        label.textContent = 'G-Force Limit:';

        // Current value display
        this.valueDisplay = document.createElement('div');
        this.valueDisplay.style.fontSize = '24px';
        this.valueDisplay.style.color = '#fff';
        this.valueDisplay.style.textAlign = 'center';
        this.valueDisplay.style.padding = '10px';
        this.valueDisplay.style.background = '#222';
        this.valueDisplay.style.borderRadius = '4px';
        this.valueDisplay.style.fontWeight = 'bold';
        this.valueDisplay.textContent = this.simulator.gForceThreshold.toFixed(1) + 'G';

        // Slider
        this.slider = document.createElement('input');
        this.slider.type = 'range';
        this.slider.min = '10';
        this.slider.max = '200';
        this.slider.step = '5';
        this.slider.value = this.simulator.gForceThreshold.toString();
        this.slider.style.width = '100%';
        this.slider.style.cursor = 'pointer';

        this.slider.oninput = () => {
            const newValue = parseFloat(this.slider.value);
            this.simulator.gForceThreshold = newValue;
            this.valueDisplay.textContent = newValue.toFixed(1) + 'G';
        };

        // Range labels
        const rangeLabels = document.createElement('div');
        rangeLabels.style.display = 'flex';
        rangeLabels.style.justifyContent = 'space-between';
        rangeLabels.style.fontSize = '10px';
        rangeLabels.style.color = '#666';
        rangeLabels.innerHTML = '<span>10G</span><span>200G</span>';

        thresholdRow.appendChild(label);
        thresholdRow.appendChild(this.valueDisplay);
        thresholdRow.appendChild(this.slider);
        thresholdRow.appendChild(rangeLabels);
        this.container.appendChild(thresholdRow);

        // Separator
        const hr = document.createElement('hr');
        hr.style.border = 'none';
        hr.style.borderTop = '1px solid #444';
        this.container.appendChild(hr);

        // Quick preset buttons
        const presetsLabel = document.createElement('label');
        presetsLabel.style.fontSize = '12px';
        presetsLabel.style.color = '#aaa';
        presetsLabel.textContent = 'Quick Presets:';
        this.container.appendChild(presetsLabel);

        const presets = document.createElement('div');
        presets.style.display = 'grid';
        presets.style.gridTemplateColumns = '1fr 1fr';
        presets.style.gap = '5px';

        const presetValues = [
            { label: 'Easy (100G)', value: 100 },
            { label: 'Normal (50G)', value: 50 },
            { label: 'Hard (25G)', value: 25 },
            { label: 'Extreme (10G)', value: 10 }
        ];

        presetValues.forEach(preset => {
            const btn = document.createElement('button');
            btn.textContent = preset.label;
            btn.style.padding = '6px';
            btn.style.fontSize = '11px';
            btn.style.cursor = 'pointer';
            btn.style.background = '#333';
            btn.style.color = '#fff';
            btn.style.border = '1px solid #555';
            btn.style.borderRadius = '4px';
            btn.style.transition = 'background 0.2s';

            btn.onmouseover = () => {
                btn.style.background = '#444';
            };
            btn.onmouseout = () => {
                btn.style.background = '#333';
            };

            btn.onclick = () => {
                this.simulator.gForceThreshold = preset.value;
                this.slider.value = preset.value.toString();
                this.valueDisplay.textContent = preset.value.toFixed(1) + 'G';
            };

            presets.appendChild(btn);
        });

        this.container.appendChild(presets);

        // Separator
        const hr2 = document.createElement('hr');
        hr2.style.border = 'none';
        hr2.style.borderTop = '1px solid #444';
        this.container.appendChild(hr2);

        // Keyboard hint
        const hint = document.createElement('div');
        hint.style.fontSize = '10px';
        hint.style.color = '#666';
        hint.style.textAlign = 'center';
        hint.style.marginTop = '5px';
        hint.textContent = 'Press Ctrl+G to toggle this panel';
        this.container.appendChild(hint);

        document.body.appendChild(this.container);
    }

    show() {
        this.isActive = true;
        this.container.style.display = 'flex';

        // Update display with current value
        this.slider.value = this.simulator.gForceThreshold.toString();
        this.valueDisplay.textContent = this.simulator.gForceThreshold.toFixed(1) + 'G';
    }

    hide() {
        this.isActive = false;
        this.container.style.display = 'none';
    }

    toggle() {
        if (this.isActive) {
            this.hide();
        } else {
            this.show();
        }
    }

    dispose() {
        this.hide();
        if (this.container && this.container.parentNode) {
            this.container.parentNode.removeChild(this.container);
        }
    }
}
