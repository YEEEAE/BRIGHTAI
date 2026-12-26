# Storytelling architecture

The public pages render the shared scenario catalogue in native disclosures. Within the existing lab shell, the same catalogue is displayed inside the gated workspace and points to product controls. Results continue to be produced and rendered by the existing product controllers. Opening or closing a scenario changes disclosure state only.

The product controllers own result and recovery state. Recorded evidence links use the existing contextual navigation contract and destination authorization. This implementation reuses the existing selection and Generative UI paths.
