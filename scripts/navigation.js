const navigationButtons = document.querySelectorAll('.nav-button');

navigationButtons.forEach(btn => {
    btn.addEventListener('click', () => {
        navigationButtons.forEach(button => {
            button.classList.remove('active'); 
        });
        btn.classList.add('active'); 
    });
});