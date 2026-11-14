<div wire:ignore>
    <div id="app"></div>
    <div id="layer" class="layer" style="display:none"></div>

    <script>
        window.__INITIAL_DATA__ = {!! json_encode($initialData) !!};
        window.__CURRENT_USER__ = {!! json_encode($currentUser) !!};
        window.__MODE__ = "{{ $initialMode ?? 'student' }}";
    </script>
    <script src="{{ asset('js/coworklibrary.js') }}?v={{ time() }}"></script>
</div>
